/** Só o Silva gere o portfólio (painel e API) */
const DONOS = ['silva.chamo@gmail.com', 'silva.chamo@visualdesignmoz.com'];

export function podeGerirPortfolio(email?: string): boolean {
  return DONOS.includes((email || '').trim().toLowerCase());
}
