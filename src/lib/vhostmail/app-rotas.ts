// A sessão própria da aplicação VhostMail: o nome do cookie e os pedidos onde ele vale (sem dependências, para o proxy o poder usar).

export const COOKIE_APP = 'vm_app';

/** As rotas que a aplicação chama. Em /api/vhost/email só dois pedidos aceitam a sessão dela (emailNaApp). */
export const ROTAS_DA_APP = /^\/api\/vhost\/(vhostmail(\/(caixa|contas|ia|app))?|push|traduzir|email)\/?$/;

export const emailNaApp = {
  /** só ver como vai uma cópia («Traga o Gmail») */
  GET: (sp: URLSearchParams) => !!sp.get('migracoes') && [...sp.keys()].every((k) => k === 'conta' || k === 'd' || k === 'migracoes'),
  /** só «Criar um novo e-mail» */
  POST: (acao: unknown) => acao === 'conta-criar',
};
