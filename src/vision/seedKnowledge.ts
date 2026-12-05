/**
 * Base de conhecimento inicial do EQ Vision. Textos de referência geral;
 * o administrador revisa, complementa e adiciona fotografias de referência.
 */
import type { VisionComponent } from '../types';

type Seed = Pick<VisionComponent, 'nome' | 'aliases' | 'categoria' | 'descricao' | 'caracteristicas' | 'balanceamento_usual'>;

export const SEED_KNOWLEDGE: Seed[] = [
  {
    nome: 'Rotor centrífugo de pás retas radiais',
    aliases: ['rotor radial', 'rotor de pás radiais', 'turbina de exaustor'],
    categoria: 'Rotor centrífugo',
    descricao: 'Rotor com pás planas dispostas radialmente entre disco traseiro e, eventualmente, anel frontal; escoamento entra axialmente e sai radialmente.',
    caracteristicas: 'Pás planas radiais; disco traseiro soldado; cubo com chaveta; robusto para ar com particulado',
    balanceamento_usual: 'Estático se estreito (largura muito menor que o diâmetro); dinâmico em dois planos quando largo ou em balanço com polia',
  },
  {
    nome: 'Rotor centrífugo Sirocco (pás curvadas para frente)',
    aliases: ['sirocco', 'rotor de gaiola', 'siroco', 'pás curvas para frente'],
    categoria: 'Rotor centrífugo',
    descricao: 'Rotor tipo gaiola com grande número de pás curtas curvadas no sentido de rotação, usual em fancoils e insufladores.',
    caracteristicas: 'Muitas pás estreitas; aspecto de gaiola cilíndrica; chapa fina; largura próxima ao diâmetro',
    balanceamento_usual: 'Normalmente dinâmico em dois planos (rotor largo)',
  },
  {
    nome: 'Rotor centrífugo Limit Load / pás curvadas para trás',
    aliases: ['limit load', 'backward curved', 'pás inclinadas para trás', 'airfoil'],
    categoria: 'Rotor centrífugo',
    descricao: 'Rotor com pás inclinadas ou curvadas contra o sentido de rotação, com disco e anel frontal; alta eficiência.',
    caracteristicas: 'Pás em menor número, inclinadas para trás; anel frontal cônico; perfil aerodinâmico em versões airfoil',
    balanceamento_usual: 'Dinâmico em dois planos na maioria dos casos',
  },
  {
    nome: 'Hélice / rotor axial',
    aliases: ['hélice', 'ventilador axial', 'rotor axial de pás ajustáveis'],
    categoria: 'Rotor axial',
    descricao: 'Rotor com pás fixadas a um cubo central; escoamento paralelo ao eixo.',
    caracteristicas: 'Cubo central; pás fundidas, estampadas ou ajustáveis; pequena largura axial',
    balanceamento_usual: 'Geralmente estático em um plano; dinâmico quando cubo largo ou alta rotação',
  },
  {
    nome: 'Ventilador industrial (conjunto)',
    aliases: ['ventilador', 'insuflador'],
    categoria: 'Ventilador industrial',
    descricao: 'Conjunto com carcaça (voluta ou tubular), rotor, eixo, mancais e acionamento direto ou por correias.',
    caracteristicas: 'Carcaça em voluta ou tubo; base; mancais de rolamento; motor acoplado ou por polias',
    balanceamento_usual: 'Conforme o rotor; frequentemente dinâmico com conjunto rotor/eixo/polia',
  },
  {
    nome: 'Exaustor industrial',
    aliases: ['exaustor', 'exaustor centrífugo', 'exaustor de despoeiramento'],
    categoria: 'Exaustor',
    descricao: 'Ventilador centrífugo aplicado à exaustão de ar, gases ou particulados.',
    caracteristicas: 'Voluta com boca de sucção; rotor centrífugo; acionamento por correias (polia) ou direto',
    balanceamento_usual: 'Dinâmico em dois planos para conjunto rotor/eixo e polia em balanço',
  },
  {
    nome: 'Rotor de motor elétrico de indução',
    aliases: ['rotor gaiola de esquilo', 'induzido', 'rotor de motor'],
    categoria: 'Rotor de motor elétrico',
    descricao: 'Núcleo de chapas laminadas com barras e anéis de curto-circuito, montado sobre eixo com assentos de rolamento.',
    caracteristicas: 'Pacote de chapas; anéis de curto em alumínio com aletas; ventoinha; ponta de eixo com chaveta',
    balanceamento_usual: 'Dinâmico em dois planos (anéis de curto-circuito como planos usuais)',
  },
  {
    nome: 'Eixo de transmissão',
    aliases: ['eixo', 'árvore', 'eixo-árvore'],
    categoria: 'Eixo',
    descricao: 'Elemento cilíndrico que transmite torque, com assentos de mancal, rasgos de chaveta e escalonamentos.',
    caracteristicas: 'Diâmetros escalonados; rasgos de chaveta; roscas para porcas de fixação',
    balanceamento_usual: 'Normalmente balanceado em conjunto com os componentes montados',
  },
  {
    nome: 'Polia em V',
    aliases: ['polia', 'polia de correia', 'polia multicanal'],
    categoria: 'Polia',
    descricao: 'Disco com canais em V para correias, montado por bucha cônica ou furo com chaveta.',
    caracteristicas: 'Canais em V; cubo com bucha (taper lock) ou chaveta; ferro fundido ou aço',
    balanceamento_usual: 'Estático em um plano quando isolada; dinâmico quando montada no conjunto',
  },
  {
    nome: 'Rotor de bomba centrífuga',
    aliases: ['impelidor', 'impulsor', 'rotor de bomba'],
    categoria: 'Rotor de bomba',
    descricao: 'Impelidor fechado, semiaberto ou aberto, com pás curvas entre discos; olho de sucção central.',
    caracteristicas: 'Olho de sucção; pás curvas; discos ou anel; furos de alívio; bronze, ferro fundido ou inox',
    balanceamento_usual: 'Estático para impelidores estreitos; dinâmico para largos ou multiestágio',
  },
  {
    nome: 'Rotor de turbina',
    aliases: ['turbina', 'rotor de turbina a vapor', 'turbocompressor'],
    categoria: 'Turbina',
    descricao: 'Rotor com um ou mais estágios de palhetas fixadas em discos sobre eixo; alta rotação.',
    caracteristicas: 'Palhetas em discos; múltiplos estágios; acabamento usinado; selagens labirinto',
    balanceamento_usual: 'Dinâmico em dois ou mais planos; exige grau de qualidade apertado',
  },
  {
    nome: 'Acoplamento',
    aliases: ['acoplamento elástico', 'acoplamento de engrenagens', 'luva'],
    categoria: 'Acoplamento',
    descricao: 'Conecta dois eixos transmitindo torque e compensando desalinhamentos.',
    caracteristicas: 'Dois cubos; elemento elástico, pinos, grade ou engrenagens; parafusos de união',
    balanceamento_usual: 'Estático ou dinâmico por cubo; conferir marcações de montagem',
  },
  {
    nome: 'Cilindro / rolo industrial',
    aliases: ['rolo', 'cilindro', 'rolo de transportador', 'rolo de papel'],
    categoria: 'Rolo industrial',
    descricao: 'Corpo cilíndrico longo com pontas de eixo, usado em transporte, laminação, papel ou têxtil.',
    caracteristicas: 'Relação comprimento/diâmetro elevada; tampos; pontas de eixo; revestimento eventual',
    balanceamento_usual: 'Dinâmico em dois planos (próximo aos tampos)',
  },
];
