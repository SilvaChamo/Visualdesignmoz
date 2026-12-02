/**
 * A zona DNS publicada pelo próprio servidor (domínios nos nameservers ns1..ns4). Quem publica o domínio é que manda:
 * nesses o painel lê e grava aqui; nos que usam o CDN, no CDN (Silva, 2/12/2026).
 */
import { Resolver } from 'node:dns/promises';
import { hestiaCall, hestiaCallJson } from '@/lib/hestia-client';
import { executeServerCommand } from '@/lib/server-ssh-exec';
import { ehNsNosso } from '@/lib/visualdesign-dns';
import { nomeRelativo, planear, valorComparavel, type Registo } from '@/lib/dns-zona-plano';

export const nsSaoDoServidor = (ns: string[]) => ns.length > 0 && ns.every(ehNsNosso);

/** A zona que cobre o nome, se for o servidor a publicá-la; senão null */
export async function zonaPublicadaNoServidor(host: string): Promise<string | null> {
  const resolver = new Resolver({ timeout: 2500, tries: 2 });
  resolver.setServers(['1.1.1.1', '8.8.8.8']);
  const partes = host.trim().toLowerCase().replace(/\.$/, '').split('.');
  for (let i = 0; i <= partes.length - 2; i++) {
    const zona = partes.slice(i).join('.');
    const ns = await resolver.resolveNs(zona).catch(() => [] as string[]);
    if (ns.length) return nsSaoDoServidor(ns) ? zona : null;
  }
  return null;
}

export async function lerZonaDoServidor(conta: string, zona: string): Promise<Registo[]> {
  const r = await hestiaCallJson<Record<string, Record<string, string>>>('v-list-dns-records', [conta, zona]);
  // sem leitura não se grava: pôr às cegas duplicava registos
  if (!r.ok) throw new Error(r.error);
  return Object.entries(r.data).map(([id, x]) => {
    const type = (x.TYPE || '').toUpperCase();
    return { id, name: x.RECORD || '@', type, content: valorComparavel(type, x.VALUE || '') };
  });
}

async function mandar(comando: string, args: string[]): Promise<void> {
  const r = await hestiaCall(comando, args);
  if (!r.ok) throw new Error(r.error || 'o servidor recusou');
}

/** Põe um registo na zona: cria, corrige o que lá estava ou deixa como está */
export async function porNaZonaDoServidor(
  conta: string,
  zona: string,
  registo: { type: string; name: string; content: string; ttl?: number; priority?: number },
): Promise<{ ok: boolean; name: string; type: string; action?: string; error?: string }> {
  const base = { name: registo.name, type: registo.type };
  try {
    const nome = nomeRelativo(registo.name, zona);
    const plano = planear(await lerZonaDoServidor(conta, zona), zona, { name: nome, type: registo.type, content: registo.content });
    for (const id of plano.apagar) await mandar('v-delete-dns-record', [conta, zona, id]);
    const prio = registo.priority != null ? String(registo.priority) : '';
    const ttl = String(registo.ttl || 3600);
    if (plano.mudar) await mandar('v-change-dns-record', [conta, zona, plano.mudar, nome, registo.type, registo.content, prio, '', ttl]);
    else if (plano.criar) await mandar('v-add-dns-record', [conta, zona, nome, registo.type, registo.content, prio, '', '', ttl]);
    return { ...base, ok: true, action: plano.mudar ? 'updated' : plano.criar ? 'created' : 'skipped' };
  } catch (e) {
    return { ...base, ok: false, action: 'error', error: e instanceof Error ? e.message : 'erro' };
  }
}

/** Os NS da zona passam a ser os que o registo do domínio tem (só se forem todos nossos). Devolve-os se mudou. */
export async function alinharNameservers(conta: string, zona: string): Promise<string | null> {
  const pai = zona.split('.').slice(1).join('.');
  // pergunta-se à zona de cima: os resolvedores públicos devolvem os NS escritos na própria zona, não os do registo
  const saida = await executeServerCommand(
    `p=$(dig +short NS ${pai} | head -n1); [ -n "$p" ] && dig +norecurse +noall +authority +answer +time=3 NS ${zona} @"$p"`,
    { timeoutMs: 20_000 },
  );
  const registo = [...new Set([...saida.matchAll(/\sNS\s+(\S+?)\.?\s*$/gm)].map((m) => m[1].toLowerCase()))].sort();
  if (registo.length < 2 || !registo.every(ehNsNosso)) return null;
  const atuais = (await lerZonaDoServidor(conta, zona)).filter((x) => x.type === 'NS' && x.name === '@');
  const faltam = registo.filter((n) => !atuais.some((x) => x.content === n));
  const sobram = atuais.filter((x) => !registo.includes(x.content));
  if (!faltam.length && !sobram.length) return null;
  // primeiro os novos: a zona nunca fica sem nameservers
  for (const n of faltam) await mandar('v-add-dns-record', [conta, zona, '@', 'NS', n]);
  for (const x of sobram) await mandar('v-delete-dns-record', [conta, zona, x.id]);
  return registo.join(', ');
}
