/** Só o Silva gere o portfólio (painel e API) */
const DONOS = ['silva.chamo@gmail.com', 'silva.chamo@visualdesignmoz.com'];

export function podeGerirPortfolio(email?: string): boolean {
  return DONOS.includes((email || '').trim().toLowerCase());
}

/** Os serviços que a VisualDesign presta: cada trabalho do portfólio leva um */
export const SERVICOS_PORTFOLIO = ['Web Design', 'Sistemas e plataformas', 'Loja online', 'Design Gráfico', 'Branding e identidade visual', 'Marketing Digital', 'Redes sociais', 'SEO', 'Alojamento Web', 'Domínios', 'E-mail Profissional', 'Certificados SSL', 'Suporte e manutenção', 'Brindes e material promocional', 'Feiras e eventos'];

/** Um trabalho sem site (design, brindes, eventos…) guarda-se com uma chave deste tipo no lugar do domínio */
export const eTrabalho = (dominio: string) => dominio.endsWith('.trabalho.local');

/** Os 5 espaços para imagens da dashboard de cada site */
export const DASHBOARDS = ['dashboard', 'dashboard2', 'dashboard3', 'dashboard4', 'dashboard5'] as const;
