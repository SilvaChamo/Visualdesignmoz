/** Só o Silva gere o portfólio (painel e API) */
const DONOS = ['silva.chamo@gmail.com', 'silva.chamo@visualdesignmoz.com'];

export function podeGerirPortfolio(email?: string): boolean {
  return DONOS.includes((email || '').trim().toLowerCase());
}

/** As duas categorias do portfólio: o que não é Design Gráfico conta como Web Design */
export const DESIGN_GRAFICO = 'Design Gráfico';
export const SERVICOS_PORTFOLIO = ['Web Design', DESIGN_GRAFICO];

/** Um trabalho sem site (design, brindes, eventos…) guarda-se com uma chave deste tipo no lugar do domínio */
export const eTrabalho = (dominio: string) => dominio.endsWith('.trabalho.local');

/** Os 5 espaços para imagens da dashboard de cada site */
export const DASHBOARDS = ['dashboard', 'dashboard2', 'dashboard3', 'dashboard4', 'dashboard5'] as const;
