import { EMAIL_PLANS, getEmailCyclePrice, type EmailPlanDef } from '@/lib/email-plans';
import { CLIENTE_CSS, CLIENTE_JS } from './cliente';
import { DEFINICOES_CSS, DEFINICOES_JS } from './definicoes';
import { EDITOR_CSS, EDITOR_JS } from './editor';
import { INTEGRACAO_CSS, INTEGRACAO_JS } from './integracao';
import { MODELO_BASE } from './modelo';
import { OFFLINE_JS } from './offline';
import { INGLES, INGLES_JS, MESES_EN } from './ingles';

export type PastaVhostmail = 'inbox' | 'sent';

export interface OpcoesVhostmail {
  /** endereço da caixa aberta (ex.: admin@visualdesignmoz.com) */
  conta: string;
  pasta: PastaVhostmail;
  tema: 'light' | 'dark';
  /** língua do painel: em inglês a interface do VhostMail traduz-se (ver ingles.ts) */
  lang?: 'pt' | 'en';
  /** pacote da conta no servidor (ex.: VD-Email-Basico), só para dizer qual é o plano actual */
  plano: string;
}

const milhares = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

function itensDoPlano(p: EmailPlanDef): string[] {
  return [
    p.accounts === null ? 'Contas de e-mail ilimitadas' : p.accounts + ' contas de e-mail',
    p.storageGb + ' GB de armazenamento',
    '1 domínio de e-mail',
    'POP3 / IMAP / SMTP',
    'Anti-spam avançado',
    'Suporte 24h',
  ];
}

/** Os planos de e-mail que existem (Básico, Premium e Enterprise), com o preço anual de /precos/email */
export function planosParaVhostmail(planoActual: string) {
  const atual = EMAIL_PLANS.find((p) => p.hestiaPackage.toLowerCase() === planoActual.toLowerCase());
  return {
    planos: EMAIL_PLANS.map((p) => ({
      id: p.id,
      nome: p.label,
      preco: milhares(getEmailCyclePrice(p, 'annual')) + ' MT',
      ciclo: '/ano',
      itens: itensDoPlano(p),
      popular: p.popular,
      actual: atual?.id === p.id,
    })),
    planoTxt: atual ? atual.label : planoActual || 'Incluído no seu plano',
  };
}

/** JSON seguro para pôr dentro de um <script> */
const jsonSeguro = (v: unknown) => JSON.stringify(v).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');

/** A página do VhostMail (o maquete aprovado) já com a conta, a pasta, o tema e os planos reais */
export function montarVhostmail(o: OpcoesVhostmail): string {
  const { planos, planoTxt } = planosParaVhostmail(o.plano);
  const cfg = {
    conta: o.conta,
    pasta: o.pasta,
    tema: o.tema,
    planos,
    planoTxt,
    planoCodigo: o.plano,
    ...(o.lang === 'en' ? { dic: INGLES, meses: MESES_EN } : {}),
  };
  // VhostMail instalável no computador (PWA só do VhostMail; Silva, 18/11/2026): manifesto, cor da janela e ícone para o iPhone/Mac
  const instalavel = '<link rel="manifest" href="/vhostmail.webmanifest"><meta name="theme-color" content="#E5202E"><meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="VhostMail"><link rel="apple-touch-icon" href="/icons/icon-192x192.png">';
  const comCfg = MODELO_BASE.replace('<title>VhostMail</title>', () => '<title>VhostMail</title>' + instalavel).replace('</style></head>', () => INTEGRACAO_CSS + CLIENTE_CSS + EDITOR_CSS + DEFINICOES_CSS + '</style></head>').replace('/*__VM_CFG__*/', () => 'window.VM_CFG=' + jsonSeguro(cfg) + ';');
  return comCfg + '\n' + INTEGRACAO_JS + '\n' + OFFLINE_JS + '\n' + CLIENTE_JS + '\n' + EDITOR_JS + '\n' + DEFINICOES_JS + '\n' + INGLES_JS + '</script></body></html>';
}
