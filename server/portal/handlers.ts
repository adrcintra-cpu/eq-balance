/**
 * Endpoints da área do cliente:
 *  POST /api/portal/login   { email }                         → envia link de acesso (resposta sempre genérica)
 *  POST /api/portal/invite  { client_id, email, nome, enviar } → admin convida contato do cliente
 *  POST /api/portal/notify  { report_id }                      → avisa os contatos do cliente sobre relatório aprovado
 */
import {
  accessLink, adminClient, appUrl, emailConfigured, err, esc, isEmail, isResult, isUuid, layout, logEmail, normEmail, ok,
  recentEmails, sendMail, staffCaller, type Env, type HandlerInput, type HandlerResult,
} from './common.js';

const body = (input: HandlerInput) => (input.body && typeof input.body === 'object' ? input.body as Record<string, unknown> : {});
const GENERIC = 'Se este e-mail tiver acesso à área do cliente, enviamos um link para entrar. Confira a caixa de entrada e o spam.';

// ---------------------------------------------------------------- login por link

export async function handlePortalLogin(input: HandlerInput, env: Env): Promise<HandlerResult> {
  if (input.method !== 'POST') return err(405, 'METODO', 'Use POST.');
  const sb = adminClient(env);
  if (!sb) return err(503, 'CONFIG', 'Área do cliente indisponível no momento.');
  if (!emailConfigured(env)) return err(503, 'EMAIL_NAO_CONFIGURADO', 'O envio de e-mails ainda não foi configurado. Peça o link de acesso à Equilíbrio Preditiva.');
  const raw = body(input).email;
  if (!isEmail(raw)) return err(400, 'EMAIL_INVALIDO', 'Informe um e-mail válido.');
  const email = normEmail(raw);

  // limite: 5 links por hora por e-mail (resposta continua genérica)
  if ((await recentEmails(sb, email, 'login', 60)) >= 5) return ok({ message: GENERIC });

  const { data: prof } = await sb.from('profiles').select('id, role, ativo').eq('email', email).maybeSingle();
  if (!prof || prof.role !== 'cliente' || !prof.ativo) {
    await logEmail(sb, email, 'login', false);
    return ok({ message: GENERIC });
  }
  const { count } = await sb.from('client_users').select('client_id', { count: 'exact', head: true }).eq('user_id', prof.id).eq('ativo', true);
  if (!count) { await logEmail(sb, email, 'login', false); return ok({ message: GENERIC }); }

  const link = await accessLink(sb, env, email);
  if (!link) return err(500, 'LINK', 'Não foi possível gerar o link agora. Tente novamente em instantes.');
  const sent = await sendMail(env, {
    to: email,
    subject: 'Seu link de acesso — Área do Cliente Equilíbrio Preditiva',
    text: `Para entrar na área do cliente da Equilíbrio Preditiva, abra o link abaixo (válido por 1 hora, uso único):\n\n${link}\n\nSe você não pediu este acesso, ignore este e-mail.`,
    html: layout(env, 'Seu link de acesso',
      '<p>Clique no botão abaixo para entrar na <b>Área do Cliente</b> e consultar os relatórios de balanceamento da sua empresa.</p><p>O link vale por <b>1 hora</b> e pode ser usado uma única vez.</p>',
      { label: 'Entrar na área do cliente', href: link },
      'Se você não pediu este acesso, ignore este e-mail — ninguém entra sem clicar no link.'),
  });
  await logEmail(sb, email, 'login', sent.ok);
  return ok({ message: GENERIC });
}

// ---------------------------------------------------------------- convite (admin)

export async function handlePortalInvite(input: HandlerInput, env: Env): Promise<HandlerResult> {
  if (input.method !== 'POST') return err(405, 'METODO', 'Use POST.');
  const sb = adminClient(env);
  if (!sb) return err(503, 'CONFIG', 'Servidor sem SUPABASE_URL/SUPABASE_SERVICE_ROLE_KEY.');
  const caller = await staffCaller(sb, input, true);
  if (isResult(caller)) return caller;

  const b = body(input);
  if (!isUuid(b.client_id)) return err(400, 'CLIENTE', 'Cliente inválido.');
  if (!isEmail(b.email)) return err(400, 'EMAIL_INVALIDO', 'Informe um e-mail válido.');
  const email = normEmail(b.email);
  const nome = typeof b.nome === 'string' ? b.nome.trim().slice(0, 120) : '';
  const enviar = b.enviar !== false;
  const querLink = b.link === true; // convite também pelo WhatsApp

  const { data: client } = await sb.from('clients').select('id, razao_social, nome_fantasia').eq('id', b.client_id).maybeSingle();
  if (!client) return err(404, 'CLIENTE', 'Cliente não encontrado.');
  const empresa = client.nome_fantasia || client.razao_social;

  // usuário já existe?
  const { data: existing } = await sb.from('profiles').select('id, role, ativo').eq('email', email).maybeSingle();
  let userId: string;
  if (existing) {
    if (existing.role !== 'cliente') return err(409, 'EQUIPE', 'Este e-mail pertence a um usuário da equipe. Use outro e-mail para o acesso do cliente.');
    userId = existing.id;
    if (!existing.ativo) await sb.from('profiles').update({ ativo: true }).eq('id', userId);
  } else {
    const { data, error } = await sb.auth.admin.createUser({
      email, email_confirm: true, app_metadata: { portal: 'cliente' }, user_metadata: { nome: nome || email.split('@')[0] },
    });
    if (error || !data.user) return err(500, 'CRIAR', `Não foi possível criar o acesso: ${error?.message ?? 'erro desconhecido'}`);
    userId = data.user.id;
    // garantia: o perfil precisa ser 'cliente' (o gatilho do banco já faz isso pelo app_metadata)
    await sb.from('profiles').update({ role: 'cliente', ativo: true, ...(nome ? { nome } : {}) }).eq('id', userId);
  }

  const { error: linkErr } = await sb.from('client_users').upsert(
    { user_id: userId, client_id: client.id, email, nome, ativo: true, convidado_por: caller.id },
    { onConflict: 'user_id,client_id' },
  );
  if (linkErr) return err(500, 'VINCULO', linkErr.message);

  const link = await accessLink(sb, env, email);
  let emailed = false;
  if (enviar && emailConfigured(env) && link) {
    const sent = await sendMail(env, {
      to: email,
      subject: `${empresa}: acesso aos relatórios de balanceamento`,
      text: `Olá${nome ? `, ${nome}` : ''}!\n\nA Equilíbrio Preditiva liberou seu acesso à Área do Cliente da ${empresa}. Lá ficam todos os relatórios de balanceamento aprovados, para consultar e baixar quando precisar.\n\nPrimeiro acesso (link válido por 1 hora):\n${link}\n\nDepois, entre sempre por ${appUrl(env)}/cliente — basta informar seu e-mail para receber um novo link.`,
      html: layout(env, 'Seu acesso à Área do Cliente',
        `<p>Olá${nome ? `, ${esc(nome)}` : ''}!</p><p>A <b>Equilíbrio Preditiva</b> liberou seu acesso à Área do Cliente da <b>${esc(empresa)}</b>. Lá ficam todos os relatórios de balanceamento aprovados, para consultar e baixar quando precisar.</p>`,
        { label: 'Fazer o primeiro acesso', href: link },
        `O botão vale por 1 hora. Depois, entre sempre por <a href="${appUrl(env)}/cliente" style="color:#ee8131">${appUrl(env).replace(/^https?:\/\//, '')}/cliente</a> — basta informar seu e-mail para receber um novo link. Não há senha.`),
    });
    emailed = sent.ok;
    await logEmail(sb, email, 'convite', sent.ok);
  }
  return ok({
    ok: true, user_id: userId, emailed,
    email_configurado: emailConfigured(env),
    // o mesmo link (gerar outro invalidaria o do e-mail) vai para o WhatsApp quando pedido,
    // ou sempre que o e-mail não saiu
    link: querLink || !emailed ? link : null,
  });
}

// ---------------------------------------------------------------- aviso de relatório aprovado

export async function handlePortalNotify(input: HandlerInput, env: Env): Promise<HandlerResult> {
  if (input.method !== 'POST') return err(405, 'METODO', 'Use POST.');
  const sb = adminClient(env);
  if (!sb) return err(503, 'CONFIG', 'Servidor sem SUPABASE_URL/SUPABASE_SERVICE_ROLE_KEY.');
  const caller = await staffCaller(sb, input, false);
  if (isResult(caller)) return caller;
  const reportId = body(input).report_id;
  if (!isUuid(reportId)) return err(400, 'RELATORIO', 'Relatório inválido.');

  const { data: pub } = await sb.from('report_pdfs').select('report_id, client_id, notificado_em').eq('report_id', reportId).maybeSingle();
  if (!pub) return err(404, 'NAO_PUBLICADO', 'Relatório ainda não publicado na área do cliente.');
  if (pub.notificado_em) return ok({ enviados: 0, ja_avisado: true });
  if (!emailConfigured(env)) return ok({ enviados: 0, email_configurado: false });

  const [{ data: rep }, { data: client }, { data: contacts }] = await Promise.all([
    sb.from('reports').select('numero, revisao, equipamento_ident, data, status, demonstrativo').eq('id', reportId).maybeSingle(),
    sb.from('clients').select('razao_social, nome_fantasia').eq('id', pub.client_id).maybeSingle(),
    sb.from('client_users').select('email, nome, user_id').eq('client_id', pub.client_id).eq('ativo', true),
  ]);
  if (!rep || rep.status !== 'aprovado' || rep.demonstrativo) return ok({ enviados: 0 });
  const empresa = client?.nome_fantasia || client?.razao_social || '';
  const num = `${rep.numero}${rep.revisao ? ` rev. ${rep.revisao}` : ''}`;
  const dataStr = new Date(rep.data).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
  const href = `${appUrl(env)}/cliente?r=${reportId}`;

  let enviados = 0;
  for (const c of contacts ?? []) {
    if ((await recentEmails(sb, c.email, 'aviso', 60)) >= 30) continue;
    const sent = await sendMail(env, {
      to: c.email,
      subject: `Relatório ${num} disponível — ${rep.equipamento_ident || empresa}`,
      text: `Olá${c.nome ? `, ${c.nome}` : ''}!\n\nO relatório de balanceamento ${num}${rep.equipamento_ident ? ` (${rep.equipamento_ident})` : ''}, de ${dataStr}, foi aprovado e já está na Área do Cliente da ${empresa}:\n${href}`,
      html: layout(env, 'Novo relatório disponível',
        `<p>Olá${c.nome ? `, ${esc(c.nome)}` : ''}!</p><p>O relatório de balanceamento <b>${esc(num)}</b>${rep.equipamento_ident ? ` — <b>${esc(rep.equipamento_ident)}</b>` : ''}, de ${dataStr}, foi aprovado e já está disponível na Área do Cliente da <b>${esc(empresa)}</b>.</p>`,
        { label: 'Ver relatório', href },
        'Para entrar, informe seu e-mail na página e você recebe um link de acesso. Não há senha.'),
    });
    await logEmail(sb, c.email, 'aviso', sent.ok);
    if (sent.ok) enviados++;
  }
  await sb.from('report_pdfs').update({ notificado_em: new Date().toISOString(), notificados: enviados }).eq('report_id', reportId);
  return ok({ enviados, email_configurado: true });
}
