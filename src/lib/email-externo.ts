// Quem recebe o e-mail de um domínio, quando não é este servidor (Silva, 30/11/2026: o «Reprocessar DNS» avisa antes de
// mexer no e-mail de um domínio gerido pela Google, Microsoft ou outra plataforma). Vê-se pelo MX do DNS público.
import { Resolver } from 'node:dns/promises';

/** `quem` vazio = o DNS não respondeu e não se sabe (pergunta-se na mesma, para não estragar o e-mail de ninguém) */
export type EmailFora = { quem: string; mx: string[] };

type Dns = { resolveMx(nome: string): Promise<{ exchange: string; priority: number }[]>; resolve4(nome: string): Promise<string[]> };

const NOMES: [RegExp, string][] = [
  [/(^|\.)(google|googlemail)\.com$/, 'Google'],
  [/(^|\.)outlook\.com$/, 'Microsoft'],
  [/(^|\.)zoho(mail)?\.[a-z.]+$/, 'Zoho'],
];

const naoExiste = (e: unknown) => ['ENOTFOUND', 'ENODATA'].includes((e as { code?: string })?.code || '');

function publico(): Dns {
  const r = new Resolver({ timeout: 3000, tries: 2 });
  r.setServers(['1.1.1.1', '8.8.8.8']);
  return r;
}

/** null = o domínio não recebe e-mail noutro sítio (não tem MX, ou o principal é este servidor) */
export async function emailFora(dominio: string, ip: string, dns: Dns = publico()): Promise<EmailFora | null> {
  let registos: { exchange: string; priority: number }[];
  try {
    registos = await dns.resolveMx(dominio);
  } catch (e) {
    return naoExiste(e) ? null : { quem: '', mx: [] };
  }
  // «MX nulo» (um ponto): o domínio declara que não recebe e-mail
  const mx = registos.map((x) => ({ nome: x.exchange.toLowerCase().replace(/\.$/, ''), prio: x.priority })).filter((x) => x.nome);
  if (!mx.length) return null;
  const menor = Math.min(...mx.map((x) => x.prio));
  const principais = mx.filter((x) => x.prio === menor).map((x) => x.nome);
  let semResposta = false;
  for (const nome of principais) {
    try {
      if ((await dns.resolve4(nome)).includes(ip)) return null;
    } catch (e) {
      if (!naoExiste(e)) semResposta = true;
      // um nome do próprio domínio sem endereço é um registo partido, não é outro fornecedor
      else if (nome === dominio || nome.endsWith('.' + dominio)) return null;
    }
  }
  const conhecido = NOMES.find(([re]) => re.test(principais[0]))?.[1];
  return { quem: conhecido || (semResposta ? '' : principais[0]), mx: principais };
}
