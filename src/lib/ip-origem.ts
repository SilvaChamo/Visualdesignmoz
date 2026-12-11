/**
 * Origem de um IP (país e rede), pela consulta pública RDAP (rdap.org, a mesma já usada nos domínios). O resultado fica
 * guardado no servidor: cada IP só se consulta uma vez (as falhas voltam a tentar-se passada 1 hora).
 */
import { promises as fs } from 'fs';
import net from 'net';
import path from 'path';

export type Origem = { pais: string; paisNome: string; rede: string };
type Guardado = { pais: string; rede: string; em: number; falhou?: boolean };

const FICHEIRO = process.env.IP_ORIGEM_ESTADO || '/var/lib/visualdesign/ip-origem.json';
const VALIDADE_MS = 30 * 24 * 3600_000;
const NOVA_TENTATIVA_MS = 3600_000;
let cache: Record<string, Guardado> | null = null;

async function carregar(): Promise<Record<string, Guardado>> {
  if (cache) return cache;
  try {
    cache = JSON.parse(await fs.readFile(FICHEIRO, 'utf8')) as Record<string, Guardado>;
  } catch {
    cache = {};
  }
  return cache;
}

async function gravar() {
  try {
    await fs.mkdir(path.dirname(FICHEIRO), { recursive: true });
    await fs.writeFile(FICHEIRO, JSON.stringify(cache));
  } catch {
    /* sem pasta de estado (ex.: no computador): fica só em memória */
  }
}

function nomePais(c: string): string {
  if (!c) return '';
  try {
    return new Intl.DisplayNames(['pt-PT'], { type: 'region' }).of(c) || c;
  } catch {
    return c;
  }
}

async function consultar(ip: string): Promise<Guardado> {
  const em = Date.now();
  try {
    const r = await fetch(`https://rdap.org/ip/${encodeURIComponent(ip)}`, { redirect: 'follow', signal: AbortSignal.timeout(4000), headers: { accept: 'application/rdap+json', 'user-agent': 'VisualHost/1.0' } });
    if (!r.ok) return { pais: '', rede: '', em, falhou: true };
    const j = (await r.json()) as { country?: string; name?: string; port43?: string; handle?: string };
    // a ARIN (América do Norte) não escreve o país no registo
    const pais = (j.country || (/arin/i.test(j.port43 || '') || /^NET-/.test(j.handle || '') ? 'US' : '')).toUpperCase().slice(0, 2);
    return { pais, rede: String(j.name || '').slice(0, 60), em };
  } catch {
    return { pais: '', rede: '', em, falhou: true };
  }
}

/** Devolve a origem dos IPs já conhecidos e consulta até `max` desconhecidos (os restantes ficam para a próxima vez). */
export async function origemDeIps(ips: string[], max = 25): Promise<Record<string, Origem>> {
  const c = await carregar();
  const agora = Date.now();
  const lista = [...new Set(ips.filter((i) => net.isIP(i)))];
  const faltam = lista.filter((i) => !c[i] || (c[i].falhou ? agora - c[i].em > NOVA_TENTATIVA_MS : agora - c[i].em > VALIDADE_MS)).slice(0, max);
  for (let i = 0; i < faltam.length; i += 8) {
    await Promise.all(faltam.slice(i, i + 8).map(async (ip) => void (c[ip] = await consultar(ip))));
  }
  if (faltam.length) await gravar();
  const out: Record<string, Origem> = {};
  for (const ip of lista) if (c[ip] && !c[ip].falhou) out[ip] = { pais: c[ip].pais, paisNome: nomePais(c[ip].pais), rede: c[ip].rede };
  return out;
}
