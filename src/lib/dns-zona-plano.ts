/**
 * Como pôr um registo numa zona do servidor sem duplicar nem tocar no que não é dele (só contas, sem rede).
 * Só se mexe em registos com o mesmo nome do que se está a pôr; subdomínios, SRV e o resto da zona ficam.
 */
export type Registo = { id: string; name: string; type: string; content: string };
export type Plano = { apagar: string[]; mudar?: string; criar?: boolean };

/** Nome relativo à zona ("@" para a própria) */
export function nomeRelativo(nome: string, zona: string): string {
  const n = (nome || '').trim().toLowerCase().replace(/\.$/, '');
  if (!n || n === '@' || n === zona) return '@';
  return n.endsWith('.' + zona) ? n.slice(0, -(zona.length + 1)) : n;
}

/** Forma comparável de um valor: TXT sem aspas nem partes, os outros sem ponto final nem maiúsculas */
export function valorComparavel(tipo: string, valor: string): string {
  const v = (valor || '').trim();
  if (tipo !== 'TXT') return v.toLowerCase().replace(/\.$/, '');
  const partes = v.startsWith('"') ? v.match(/"[^"]*"/g) : null;
  return partes ? partes.map((x) => x.slice(1, -1)).join('') : v;
}

/** Sem `mudar` nem `criar`, o registo já está certo */
export function planear(existentes: Registo[], zona: string, novo: Omit<Registo, 'id'>): Plano {
  const tipo = novo.type;
  const nome = nomeRelativo(novo.name, zona);
  const noNome = existentes.filter((x) => nomeRelativo(x.name, zona) === nome);
  // um nome com CNAME é um atalho: não se lhe põe um A por cima
  if ((tipo === 'A' || tipo === 'AAAA') && noNome.some((x) => x.type === 'CNAME')) return { apagar: [] };
  const valor = valorComparavel(tipo, novo.content);
  const igual = (x: Registo) => valorComparavel(tipo, x.content) === valor;
  const unico = tipo === 'TXT' ? [/^v=spf1\b/i, /^v=DMARC1\b/i].find((re) => re.test(valor)) : undefined;
  let familia = noNome.filter((x) => x.type === tipo);
  if (unico) familia = familia.filter((x) => unico.test(valorComparavel('TXT', x.content)));
  else if (tipo === 'MX' || (tipo === 'TXT' && !nome.includes('_domainkey'))) familia = familia.filter(igual);
  // um DMARC já em quarantine ou reject nunca se baixa
  const estrito = /^v=DMARC1\b/i.test(valor) ? familia.find((x) => /\bp=(quarantine|reject)\b/i.test(x.content)) : undefined;
  const certo = estrito || familia.find(igual);
  const sobra = familia.filter((x) => x !== certo).map((x) => x.id);
  // a CNAME não convive com outros registos no mesmo nome
  const outros = tipo === 'CNAME' ? noNome.filter((x) => x.type !== 'CNAME').map((x) => x.id) : [];
  if (certo) return { apagar: [...outros, ...(unico ? sobra : [])] };
  if (sobra.length) return { mudar: sobra[0], apagar: [...outros, ...sobra.slice(1)] };
  return { criar: true, apagar: outros };
}
