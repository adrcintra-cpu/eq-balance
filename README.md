# EQ Balance — Equilíbrio Preditiva

Sistema web para elaboração, gestão e emissão de **relatórios técnicos de balanceamento industrial**.
React + TypeScript + Vite + Tailwind · Supabase (banco, autenticação e Storage) · Recharts · @react-pdf/renderer · Lucide.

Desenvolvido por Oxycom.

---

## 1. Rodar localmente

Requisitos: Node.js 20+.

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # testes da calculadora × planilha original
npm run build      # build de produção (dist/)
```

Sem arquivo `.env`, o sistema abre em **MODO DEMONSTRATIVO** (faixa escura no topo): os dados ficam no navegador
(localStorage + IndexedDB) e já existe o relatório demonstrativo Sillman / Fancoil 28. Na tela de login escolha
"Administrador" ou "Operador".

## 2. Configurar o Supabase

1. Crie um projeto em <https://supabase.com>.
2. **SQL Editor** → cole e execute `supabase/migrations/20261201000000_init.sql`
   (ou `supabase db push` com a CLI). Cria tabelas, RLS, triggers, funções e os buckets privados
   `report-photos` e `branding`.
3. **Authentication → Users → Add user** (ou *Invite*). **O primeiro usuário criado vira Administrador**;
   os seguintes entram como Operador (o administrador altera em Configurações → Usuários).
4. (Opcional) execute `supabase/seed.sql` para criar o relatório demonstrativo.
5. Copie `.env.example` para `.env` e preencha com **Project Settings → API**:

```
VITE_SUPABASE_URL=https://xxxx.supabase.co
VITE_SUPABASE_ANON_KEY=eyJ...   # chave "anon"/publishable
```

> Nunca use a `service_role` no frontend. Toda a segurança está nas políticas RLS e triggers.

### Estrutura do banco

| Tabela | Conteúdo |
|---|---|
| `profiles` | usuários, perfil `admin`/`operator`, ativo |
| `clients` | cadastro de clientes |
| `equipments` | equipamentos por cliente |
| `reports` | dados do relatório (identificação, técnicos, conclusão, status, revisão) |
| `report_measurements` | P1/P2: inicial, ângulos, final, tolerância |
| `rotor_geometries` | configuração do rotor, distâncias A/B/C, raios |
| `report_photos` | até 5 fotos (caminho no Storage, legenda, ordem, principal) |
| `report_revisions` | snapshot imutável de cada versão revisada |
| `company_settings` | identidade, contatos, numeração, parâmetros homologados, textos padrão |

Regras no banco:
- Número automático `PREFIXO-ANO-0001` (trigger, configurável).
- **Relatório aprovado é imutável** (trigger). Alterações → `create_report_revision()` cria rev. N+1 em rascunho.
- Aprovar/reprovar e excluir: somente administrador. Exclusão só de rascunhos.
- Datas de criação/alteração e usuário responsável (`created_by`/`updated_by`) gravados automaticamente.
- Fotos em bucket **privado**, acessadas por URL assinada (1 h).

## 3. Deploy na Vercel

1. Suba a pasta para um repositório GitHub.
2. Vercel → *Add New Project* → importe o repositório (framework **Vite** detectado).
3. Em *Environment Variables* adicione `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY`.
4. Deploy. O `vercel.json` já redireciona as rotas para o SPA.
5. No Supabase → Authentication → URL Configuration, adicione o domínio da Vercel em *Site URL*.

## 4. Cálculo de tolerância

Reprodução da planilha `Calculo Tolerancia Balanceamento.xls` (Plan1), estendida para dois planos:

```
ω  = RPM × 2 × 3,14 / 60        ← a planilha usa π = 3,14 (não o π exato)
U  = G × M[g] / ω    [g·mm]     ← desbalanceamento residual total admissível
Tᵢ = fᵢ × U / Rᵢ     [g]        ← tolerância no raio de correção de cada plano
```

Exemplo da planilha — G 6,3 · 150.000 g · 600 mm · 1.450 RPM → ω = 151,76667 · **T = 10,37777 g**.
`src/lib/calc.test.ts` verifica esses valores com 10 casas decimais (13 testes).

**Distribuição (Configurações → Parâmetros técnicos):**
- Plano único (Estático): f₁ = 100 % — tolerância total no raio P1.
- Dois planos: **50 % / 50 %** (padrão), percentual personalizado, ou sem distribuição automática.
- Enquanto "Regra homologada" estiver desmarcado, a distribuição em dois planos é exibida como
  **hipótese de teste pendente de homologação** na tela e no PDF.
- As tolerâncias P1/P2 são preenchidas e recalculadas automaticamente a cada alteração de peso,
  rotação, grau, raios ou tipo de balanceamento. A regra aplicada fica gravada em cada relatório.
- **Ajuste manual excepcional:** só o administrador (responsável técnico), com justificativa
  obrigatória (mín. 10 caracteres). Fica registrado quem ajustou, quando, e o valor calculado
  original — na tela e no PDF. O banco também impede o ajuste por operadores.
- Classificação: residual final ≤ tolerância adotada → verde; acima → vermelho. Não substitui a
  aprovação do responsável técnico.

> Dados demonstrativos: com 30 kg, 3.600 RPM, R 200 mm e G 6,3, U = 501,59 g·mm e a regra 50/50 dá
> **1,254 g por plano**. O protocolo original registrou 1,4 g; o sistema **não** ajusta o resultado para
> coincidir. A regra definitiva deve ser homologada pela Equilíbrio antes do uso em produção.

Para bancos já criados, aplique também `supabase/migrations/20261202000000_tolerancia_automatica.sql`.

## 5. Geometria do rotor

Quatro configurações (referência: telas *Rotor set* SCHENCK): planos entre mancais, planos em balanço
(externos), balanço à esquerda e à direita. A, B e C são as distâncias entre elementos consecutivos, da
esquerda para a direita. O mesmo modelo (`src/lib/rotor.ts`) desenha a tela (SVG) e o PDF. Quando alguma
cota é pequena demais para ser legível em escala, o desenho é marcado **DESENHO SEM ESCALA**.

## 6. PDF e compartilhamento

- A4, cabeçalho e rodapé fixos com logotipo, número, OP, data, dados institucionais e "Página X de Y".
- Timbrado opcional como fundo de página (Configurações → Identidade visual).
- Fotos reamostradas para ~1400 px / JPEG 72% (nítidas na impressão, arquivo leve para WhatsApp).
- Gráficos e desenho técnico vetoriais. Blocos não são cortados entre páginas.
- Nome automático: `Relatorio_Cliente_Equipamento_EQ-2026-0001.pdf`.
- **WhatsApp:** no celular usa Web Share API com o arquivo; no desktop baixa o PDF e abre `wa.me` com
  mensagem orientando anexar. Sem API paga, sem disparo automático.

## 7. Estrutura do código

```
src/
  lib/        calc.ts (+ testes), rotor.ts, image.ts, format.ts
  data/       api.ts (contrato), demoApi.ts, supabaseApi.ts, defaults.ts, demoSeed.ts
  components/ ui.tsx (design system), Layout.tsx, forms.tsx
  report/     ReportWizard.tsx (7 etapas), PhotoManager, RotorSvg, Results
  pdf/        ReportDocument.tsx, generate.ts, ShareButtons.tsx
  pages/      Dashboard, Reports, ReportView, Clients, ClientDetail, Equipments, Settings, Login
supabase/     migrations/ e seed.sql
```

Design system: laranja institucional `#EE8131`, grafite `#2A3543` (tokens `brand-*` e `ink-*` em
`tailwind.config.js`), Inter para texto e JetBrains Mono para números técnicos.

## 8. EQ Vision — identificação de componentes por IA (opcional)

Ao clicar em **Novo relatório**, o operador escolhe entre **Identificar componente com IA** ou
**Preencher manualmente**. Com IA:

1. Fotografa (câmera, galeria ou arquivo, arrastar e soltar) até 5 imagens: frontal, lateral, placa
   e complementares. As fotos são comprimidas (1568 px, JPEG) e já ficam salvas no relatório —
   não é preciso enviá-las de novo para o PDF.
2. O servidor envia as imagens ao modelo multimodal (padrão: **OpenAI `gpt-5.6`** com Structured
   Outputs estrito) e recebe JSON exatamente no formato definido pela Equilíbrio:

   ```json
   { "identificado": true, "nome_componente": "Rotor centrífugo", "categoria": "Ventilação industrial",
     "grupo": "Exaustor", "tipo_rotor": "Centrífugo", "descricao_tecnica": "…", "aplicacao_provavel": "…",
     "material_aparente": "Metálico", "fabricante": null, "modelo": null, "numero_serie": null,
     "potencia_cv": null, "rotacao_rpm": null, "peso_kg": null, "raio_p1_mm": null, "raio_p2_mm": null,
     "tipo_balanceamento_sugerido": null, "geometria_sugerida": null, "confianca_qualitativa": "alta",
     "evidencias_visuais": [], "identificacoes_alternativas": [], "campos_pendentes": [],
     "recomendacao": "Confirmar os dados técnicos do componente." }
   ```

   Esquema e validação em `src/vision/schema.ts`. Valores sem evidência voltam `null`; potência e
   rotação só quando impressas na placa; peso e raios só quando escritos em placa/documento. Se a
   placa estiver em kW ou hp, a IA registra o valor nas evidências e o **sistema** faz a conversão.
3. Tela de **conferência**: cada campo pode ser usado, editado ou descartado. Valores já
   preenchidos no relatório ficam **mantidos** e só são trocados com "Substituir". A rotação da placa
   do motor, o peso e os raios de correção (entradas do cálculo) nunca são aplicados sem confirmação
   explícita do operador.
4. "Confirmar e continuar" leva ao formulário com os campos preenchidos. A sugestão original e as
   escolhas do operador ficam registradas no relatório (`identificacao_ia`) e o PDF informa que a
   identificação foi assistida por IA.

Regras mantidas: a IA **não** calcula tolerâncias nem resultados, **não** aprova relatórios e não
avalia integridade mecânica. Se a IA estiver indisponível, o operador segue no preenchimento manual
com as fotos já salvas.

### Configuração

Variáveis **somente do servidor** (sem prefixo `VITE_`; no `.env` local ou na Vercel):

| Variável | Uso |
|---|---|
| `VISION_PROVIDER` | `openai` (padrão) ou `anthropic` |
| `VISION_API_KEY` | chave do provedor — nunca chega ao navegador |
| `VISION_MODEL` | opcional (padrão `gpt-5.6` / `claude-sonnet-5-5`) |
| `VISION_RATE_LIMIT_PER_HOUR` | análises por usuário/hora (padrão 30) |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | autenticar o usuário e registrar consumo (obrigatórias em produção) |

- Endpoint: `POST /api/vision/analyze` — função da Vercel em `api/vision/analyze.ts`; em
  desenvolvimento o `npm run dev` atende a mesma rota (plugin em `vite.config.ts`).
- Segurança: token do Supabase obrigatório em produção, usuário ativo, tipo e assinatura binária
  das imagens conferidos, máx. 5 imagens / 5 MB cada, limite por hora, consumo gravado em
  `ai_usage`. O endpoint não armazena imagens; elas ficam no bucket privado do relatório.
- No modo demonstrativo local, basta definir `VISION_API_KEY` no `.env` e reiniciar `npm run dev`.

### Base de conhecimento

Menu **Base EQ Vision** (administrador): componentes de referência (nome técnico, nomes
alternativos, categoria, descrição, características, balanceamento usual, fotos de referência),
identificações confirmadas pelos operadores (corrigir e **validar**) e consumo da IA. Componentes
ativos e identificações validadas são enviados como referência textual em cada análise — sem
treinar modelo próprio.

Supabase: aplique `supabase/migrations/20261203000000_eq_vision.sql` e, para a base inicial com 13
famílias de componentes, `supabase/seed_vision.sql`.

Testes: `server/vision/vision.test.ts` (provedor simulado, validação, limites, regras de conferência).

## 9. Importação de clientes em massa

Em **Clientes → Importar em massa** há duas origens, que podem ser usadas juntas:

- **Planilha Excel (.xlsx) ou CSV** — leitura no próprio navegador, sem enviar dados à IA. O
  cabeçalho é localizado automaticamente e as colunas são reconhecidas por nome (razão social,
  fantasia, CNPJ/CPF, responsável, telefone, WhatsApp, e-mail, endereço, observações; número,
  bairro, cidade, UF e CEP são unidos no endereço). O mapeamento pode ser ajustado. CSV em UTF-8 ou
  Windows-1252, separado por `;`, `,` ou tab. Há uma **planilha-modelo** para download.
- **Documentos com IA (PDF ou foto)** — cartão CNPJ, ficha cadastral, cartão de visita, pedido ou
  lista. Cada arquivo vai para `POST /api/clients/extract` (mesma chave, provedor, autenticação e
  registro de consumo do EQ Vision; limite `CLIENT_IMPORT_RATE_LIMIT_PER_HOUR`, padrão 100). A IA só
  copia o que está escrito; nada é inventado. Até 50 arquivos por vez, PDF até 3 MB.

Antes de gravar, a **prévia** mostra cada cliente editável com:
CNPJ/CPF validado pelos dígitos verificadores, e-mail, máscaras de telefone, **duplicados** (mesmo
CNPJ ou razão social de cliente já cadastrado ou repetido no lote) e itens a conferir apontados pela
IA. Duplicados começam como "Ignorar"; a opção **Completar existente** só preenche campos vazios do
cadastro atual, sem sobrescrever nada.

Supabase: aplique `supabase/migrations/20261204000000_importacao_clientes.sql` (consumo por recurso
e CNPJ único por cliente).

Testes: `server/clients/import.test.ts`.
