import { NextRequest, NextResponse } from 'next/server';
import { X509Certificate } from 'node:crypto';
import { Resolver } from 'node:dns/promises';
import { requirePanelBootstrapAccess } from '@/lib/panel-api-auth';
import { alojamentoVercel } from '@/lib/hospedagem-dns';
import { emailFora } from '@/lib/email-externo';
import { executeServerCommand } from '@/lib/server-ssh-exec';
import { hestiaCall } from '@/lib/hestia-client';
import * as hestia from '@/lib/hestia-adapter';
import { arquivarSite, snapshotPainel } from '@/lib/lixeira-servidor';
import { createCloudflareZone, deleteCloudflareDnsRecord, deleteHostARecord, findCloudflareZoneId, getCloudflareZoneStatus, listCloudflareDnsRecords, requestCloudflareActivationCheck, updateCloudflareDnsRecord, upsertCloudflareRecord, type CloudflareRecordInput } from '@/lib/cloudflare-dns';
import { provisionEmailAuthForDomain } from '@/lib/domain-email-auth';
import { ensureBrevoSender } from '@/lib/brevo-domain-auth';
import { dynadotAPI } from '@/lib/dynadot-adapter';
import { getServerHost } from '@/lib/server-config';
import { alinharNameservers, lerZonaDoServidor, nsSaoDoServidor, porNaZonaDoServidor } from '@/lib/dns-zona-servidor';
import { VISUALDESIGN_TODOS_NS } from '@/lib/visualdesign-dns';
import { esquecerLeitura, lerServidor, type LeituraServidor } from '@/lib/vhost-servidor';
import { mensagemPublica } from '@/lib/mensagem-publica';
import { lerRegisto, montarDados } from '@/lib/vhost-dados';
import { instalarWebmail } from '@/lib/vhost-passar';
import { limparSslPendente, marcarSslPendente } from '@/lib/vhost-ssl-pendente';
import { agendarSslImediato } from '@/lib/ssl-automatico';
import { garantirWebmailNaVercel } from '@/lib/webmail-vercel';

export const dynamic = 'force-dynamic';
// o pedido do SSL ao ssl-le espera pelo DNS e pelo Let's Encrypt
export const maxDuration = 120;

/**
 * /api/vhost/dominio — Gestão de domínios do painel VisualHost (Hestia + Cloudflare).
 * GET  ?conta=&d=  detalhe de um domínio: redirecionamento, SSL forçado, certificado (nunca a chave), DNS
 *                  (zona do Hestia ou da Cloudflare), regras PHP (.user.ini) e regras do VisualHost no .htaccess.
 * POST { acao, conta, dominio, … }  alterações (domínios, subdomínios, apontadores, SSL, FTP, bases de dados,
 *                  DNS, redirecionamentos, hotlink, PHP). Só nas contas que a sessão pode ver.
 */

const DOM = /^(?=.{3,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/;
const CONTA = /^[a-z0-9][a-z0-9_.-]{0,31}$/;
const MARCA_HT = ['# VisualHost: inicio (não editar à mão)', '# VisualHost: fim'];
const MARCA_INI = ['; VisualHost: inicio (não editar à mão)', '; VisualHost: fim'];
const b64 = (s: string) => Buffer.from(s, 'utf8').toString('base64');
const q = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;

type Sessao = { userId: string; email: string; role: string };

async function sessao(): Promise<{ s: Sessao } | { erro: NextResponse }> {
  const auth = await requirePanelBootstrapAccess();
  if ('error' in auth) return { erro: NextResponse.json({ erro: 'Inicie sessão no site.' }, { status: auth.error.status }) };
  return { s: { userId: auth.user.id, email: auth.user.email || '', role: auth.user.role } };
}

/** A conta tem de estar entre as que a sessão vê, e o domínio tem de ser dessa conta */
async function verificar(s: Sessao, conta: string, d: string, srv: LeituraServidor): Promise<string | null> {
  if (!CONTA.test(conta) || !DOM.test(d)) return 'Conta ou domínio inválido.';
  const dados = montarDados(srv, await lerRegisto(), s);
  if (!dados.contas[conta]) return 'Conta fora do seu painel.';
  // também os domínios só com a zona DNS (contas do plano VD-Dominio: quem comprou só o domínio)
  if (!srv.web[conta]?.[d] && !srv.mail[conta]?.[d] && !srv.dns[conta]?.[d]) return 'Esse domínio não é desta conta.';
  return null;
}

/** Pede o certificado por trás, sem fazer esperar quem criou o subdomínio: o painel mostra-o logo na lista com "A processar
 *  SSL…" (sslPendente) e tenta aos `pausa` ms, 20 s, 1 min e 3 min (o DNS novo pode demorar a chegar ao Let's Encrypt). */
function emitirSslPorTras(conta: string, dominio: string, pausa: number): void {
  void pausa;
  // vigia o DNS de 10 em 10 s e pede o certificado logo que o domínio resolver (ver ssl-automatico.ts); o painel mostra «A processar SSL…»
  agendarSslImediato(conta, dominio);
}

/** O subdomínio só abre (e o Let's Encrypt só passa) se tiver registo no DNS. Sem ele, cria o A na Cloudflare e espera
 *  uns segundos pela resposta pública. Devolve o erro, ou null se já existia ou foi criado. Domínios (não subdomínios)
 *  ficam como estão: o DNS deles é do registador. */
async function garantirDnsSubdominio(d: string, pausaMs = 6000): Promise<string | null> {
  if (zonaDe(d) === d) return null;
  const resolver = new Resolver();
  resolver.setServers(['1.1.1.1', '8.8.8.8']);
  const existe = await resolver.resolve4(d).then((r) => r.length > 0, () => false);
  if (existe) return null;
  const { pointHostingHostToServer } = await import('@/lib/hosting-site-dns');
  const dns = await pointHostingHostToServer(d).catch((e: unknown) => ({ ok: false, error: e instanceof Error ? e.message : 'erro' }));
  if (!dns.ok) return dns.error || 'erro';
  await new Promise((r) => setTimeout(r, pausaMs));
  return null;
}

/** Domínio principal da zona (sub.exemplo.co.mz → exemplo.co.mz), para procurar a zona na Cloudflare */
const zonaDe = (d: string) => {
  const p = d.split('.');
  const curto = p.length > 2 && ['co', 'com', 'org', 'net', 'gov', 'edu', 'ac'].includes(p[p.length - 2]);
  return p.slice(curto ? -3 : -2).join('.');
};

// Memória curta: o id da zona na Cloudflare quase nunca muda; os nameservers públicos também não.
const zonasCf = new Map<string, { at: number; id: Promise<string | null> }>();
function zonaCf(zona: string): Promise<string | null> {
  const m = zonasCf.get(zona);
  if (m && Date.now() - m.at < 10 * 60_000) return m.id;
  const id = findCloudflareZoneId(zona);
  zonasCf.set(zona, { at: Date.now(), id });
  id.then((x) => !x && zonasCf.delete(zona)).catch(() => zonasCf.delete(zona));
  return id;
}
const nsGuardados = new Map<string, { at: number; ns: string[] }>();
async function nameservers(zona: string): Promise<string[]> {
  const m = nsGuardados.get(zona);
  if (m && Date.now() - m.at < 5 * 60_000) return m.ns;
  try {
    const r = new Resolver({ timeout: 2500, tries: 1 });
    r.setServers(['1.1.1.1', '8.8.8.8']);
    const ns = (await r.resolveNs(zona)).map((x) => x.toLowerCase().replace(/\.$/, '')).filter((x) => /^[a-z0-9.-]+$/.test(x)).sort().slice(0, 6);
    nsGuardados.set(zona, { at: Date.now(), ns });
    return ns;
  } catch {
    return m?.ns || [];
  }
}
const usaNameserversCloudflare = (ns: string[]) =>
  ns.length > 0 && ns.every((name) => /^[a-z0-9-]+\.ns\.cloudflare\.com$/.test(name));

const alojamentoVercelPublico = alojamentoVercel;

/** Quem publica o domínio manda: nos nameservers do servidor vale a zona do servidor, mesmo que haja uma no CDN */
const publicadoAqui = async (zona: string) => nsSaoDoServidor(await nameservers(zona));
const zonaCfQueManda = async (zona: string) => ((await publicadoAqui(zona)) ? null : zonaCf(zona));
/** A zona do servidor desta conta que cobre o domínio (a própria ou a do domínio principal) */
const zonaServidor = (conta: string, d: string, srv: LeituraServidor) => [d, zonaDe(d)].find((z) => srv.dns[conta]?.[z]) || '';

type DnsDominio = { fonte: 'hestia' | 'cloudflare' | 'nenhuma'; zona: string; cloudflareAutoritativa?: boolean; registos: { id: string; nome: string; tipo: string; valor: string; ttl: number; prio?: string; proxied?: boolean }[] };

/** Registos da zona no CDN, só quando o domínio não está publicado pelo servidor */
async function dnsCloudflare(d: string): Promise<DnsDominio> {
  const zona = zonaDe(d);
  const zid = await zonaCfQueManda(zona);
  if (!zid) return { fonte: 'nenhuma', zona: '', registos: [] };
  const regs = await listCloudflareDnsRecords(zid, zona);
  return {
    fonte: 'cloudflare',
    zona,
    registos: regs.map((x) => ({ id: x.id, nome: x.name, tipo: x.type, valor: x.content, ttl: x.ttl, prio: x.priority != null ? String(x.priority) : undefined, proxied: x.proxied })),
  };
}

/** Tipos de registo que o painel muda na Cloudflare (os outros veem-se, mas mudam-se lá) */
const NA_CLOUDFLARE = ['A', 'AAAA', 'CNAME', 'TXT', 'MX'];

type ItemRelatorio = { nome: string; estado: 'novo' | 'certo' | 'falhou' | 'pendente'; detalhe?: string };

/** Confere no DNS público se o e-mail do domínio está autenticado (o que o Gmail exige: SPF ou DKIM). Devolve os
 *  problemas que ainda se vêem — o DNS novo pode demorar uns minutos a chegar a todos os resolvedores. */
async function conferirEmailDns(d: string, ip: string): Promise<string[]> {
  const r = new Resolver({ timeout: 3000, tries: 1 });
  r.setServers(['1.1.1.1', '8.8.8.8']);
  const txt = async (nome: string) => (await r.resolveTxt(nome).catch(() => [] as string[][])).map((x) => x.join(''));
  const [raiz, dmarc, dkim, mx] = await Promise.all([txt(d), txt('_dmarc.' + d), txt('mail._domainkey.' + d), r.resolveMx(d).catch(() => [])]);
  const problemas: string[] = [];
  const spf = raiz.filter((x) => /^v=spf1\b/i.test(x));
  if (!spf.length) problemas.push('SPF em falta');
  else if (spf.length > 1) problemas.push('há mais de um SPF');
  else if (!spf[0].includes('ip4:' + ip)) problemas.push('o SPF não inclui o IP do servidor (' + ip + ')');
  if (!dkim.some((x) => /^v=DKIM1/i.test(x))) problemas.push('DKIM do servidor (mail._domainkey) em falta');
  if (!dmarc.some((x) => /^v=DMARC1/i.test(x))) problemas.push('DMARC em falta');
  if (!mx.length) problemas.push('MX em falta');
  return problemas;
}

/** DKIM do servidor de e-mail (Exim): é com esta chave (selector "mail") que o servidor assina o que envia. Cria a chave
 *  se ainda não existir e devolve o valor TXT para publicar. Sem isto o Gmail recusa ("DKIM = did not pass"). */
async function dkimDoServidor(conta: string, d: string): Promise<string | null> {
  const ficheiro = `/usr/local/hestia/data/users/${conta}/mail/${d}.pub`;
  const ler = async () => {
    const out = await executeServerCommand(`cat ${q(ficheiro)} 2>/dev/null`, { timeoutMs: 15_000 }).catch(() => '');
    const chave = out.split('\n').filter((l) => l && !l.startsWith('-----')).join('').replace(/\s+/g, '');
    return /^[A-Za-z0-9+/=]{100,}$/.test(chave) ? chave : null;
  };
  let chave = await ler();
  if (!chave) {
    await hestiaCall('v-add-mail-domain-dkim', [conta, d]).catch(() => null);
    chave = await ler();
  }
  return chave ? `v=DKIM1; k=rsa; p=${chave}` : null;
}

/** "Reprocessar DNS" (Gerir domínio, Silva 16/10/2026; na lista de Domínios, 20/10/2026): repõe na Cloudflare os
 *  registos-base de um domínio alojado aqui, para os domínios com registos em falta ficarem ligados como os outros.
 *  Cria a zona se faltar; o site (@ e www, ou o subdomínio) aponta para este servidor, a não ser que esteja noutro
 *  sítio (ex.: Vercel); o e-mail (MX, SPF, DKIM da Brevo e do servidor, DMARC, mail/webmail) se estiver aqui. Serve
 *  também os domínios registados fora da Dynadot: a zona e os registos fazem-se na Cloudflare e, se os nameservers
 *  públicos não forem os dela, muda-os na Dynadot (quando o domínio está lá) ou diz quais pôr no registador. No fim
 *  confere o DNS público. O que já está certo fica como está, com o proxy que tinha. */
async function reprocessarDns(conta: string, d: string, srv: LeituraServidor, ligarEmail = false, admin = false, decisao?: unknown) {
  // E-mail gerido fora (Google, Microsoft…): antes de criar ou mudar o que quer que seja, avisa-se e a pessoa escolhe; «só o site»
  // deixa o e-mail como está (Silva, 30/11/2026)
  const soSite = decisao === 'so-site';
  if (!soSite && decisao !== 'continuar' && (ligarEmail || srv.mail[conta]?.[d])) {
    const fora = await emailFora(d, getServerHost());
    if (fora) {
      const siteVercel = (await alojamentoVercelPublico(d)) === true;
      return NextResponse.json({ erro: 'O e-mail deste domínio é gerido fora deste servidor. Nada foi alterado.', confirmar: { ...fora, siteVercel } }, { status: 409 });
    }
  }
  // o administrador vê o erro explícito (que serviço falhou); os outros uma frase genérica, sem nomes de terceiros (Silva, 26/10/2026)
  const pub = (m?: string, quando?: string) => mensagemPublica(m, admin, quando);
  const zona = zonaDe(d);
  // O que o painel mostra no cartão do relatório: verde = posto agora ("novo") ou já estava certo ("certo");
  // vermelho = falhou; laranja = ainda não se vê no DNS público ("pendente")
  const itens: ItemRelatorio[] = [];
  // quem publica o domínio manda: nos nameservers do servidor repõe-se a zona do servidor; senão a do CDN
  const aqui = await publicadoAqui(zona);
  const falhaZona = (m?: string) => NextResponse.json({ erro: admin ? 'Não foi possível criar a zona DNS: ' + m : 'Não foi possível criar a zona DNS. Tente de novo; se continuar, contacte o suporte.' }, { status: 502 });
  let zid = '';
  let nsDoCdn: string[] = [];
  if (!aqui) {
    const z = await createCloudflareZone(zona);
    if (!z.ok) return falhaZona(z.error);
    zid = z.zoneId;
    nsDoCdn = z.nameServers;
    if (!z.alreadyExisted) {
      zonasCf.delete(zona);
      itens.push({ nome: 'Zona DNS', estado: 'novo', detalhe: 'criada' });
    }
  } else if (!srv.dns[conta]?.[zona]) {
    if (d !== zona && !srv.web[conta]?.[zona]) return falhaZona('o domínio principal não é desta conta');
    const z = await hestia.addDnsZone(conta, zona);
    if (!z.ok) return falhaZona(z.error);
    esquecerLeitura();
    itens.push({ nome: 'Zona DNS', estado: 'novo', detalhe: 'criada' });
  }
  const lerZona = async () => (aqui ? lerZonaDoServidor(conta, zona).catch(() => []) : listCloudflareDnsRecords(zid, zona));
  const criarRegisto = (r: CloudflareRecordInput) => (aqui ? porNaZonaDoServidor(conta, zona, r) : upsertCloudflareRecord(zid, zona, r));
  const mudarRegisto = (id: string, r: CloudflareRecordInput) => (aqui ? porNaZonaDoServidor(conta, zona, r) : updateCloudflareDnsRecord(zid, id, zona, r));
  const w = srv.web[conta]?.[d];
  if (w && (await alojamentoVercelPublico(d)) !== true) {
    const ip = (w.IP || getServerHost()).trim();
    const atuais = await lerZona();
    for (const nome of d === zona ? ['@', 'www'] : [d.slice(0, -(zona.length + 1))]) {
      const rotulo = 'A ' + (nome === '@' ? zona : nome);
      const doNome = atuais.filter((x) => x.name === nome && ['A', 'AAAA', 'CNAME'].includes(x.type));
      // já aponta para aqui, ou é um CNAME (ex.: www → o domínio): fica como está
      if (doNome.some((x) => (x.type === 'A' && x.content === ip) || x.type === 'CNAME')) {
        itens.push({ nome: rotulo, estado: 'certo' });
        continue;
      }
      const a = doNome.find((x) => x.type === 'A');
      const x = a
        ? await mudarRegisto(a.id, { type: 'A', name: nome, content: ip })
        : await criarRegisto({ type: 'A', name: nome, content: ip, proxied: false });
      itens.push({ nome: rotulo, estado: x.ok ? 'novo' : 'falhou', detalhe: x.ok ? '→ ' + ip : pub(x.error) });
    }
  }
  let temEmail = !soSite && !!srv.mail[conta]?.[d];
  if (soSite) itens.push({ nome: 'E-mail', estado: 'certo', detalhe: 'ficou como está' });
  // Pedido do ecrã de e-mail (Silva, 26/10/2026): o domínio ainda não recebe e-mail aqui — liga-se primeiro (v-add-mail-domain, que
  // gera o DKIM e mexe no DNS: damos-lhe folga) e logo a seguir repõem-se os registos de e-mail, como neste mesmo botão
  if (!temEmail && ligarEmail && !soSite) {
    const x = await hestiaCall('v-add-mail-domain', [conta, d], { timeoutMs: 60_000, sshTimeoutMs: 60_000 });
    if (!x.ok) return NextResponse.json({ erro: admin ? 'Não foi possível ligar o e-mail neste domínio: ' + (x.error || 'o servidor recusou') : 'Não foi possível ligar o e-mail neste domínio. Tente de novo; se continuar, contacte o suporte.' }, { status: 502 });
    esquecerLeitura();
    itens.push({ nome: 'E-mail neste servidor', estado: 'novo', detalhe: 'domínio de e-mail ligado' });
    temEmail = true;
  }
  if (temEmail) {
    const e = await provisionEmailAuthForDomain(d, { rapido: true });
    for (const x of e.records) itens.push({ nome: `${x.type} ${x.name}`, estado: !x.ok ? 'falhou' : x.action === 'skipped' ? 'certo' : 'novo', detalhe: !x.ok ? pub(x.error) : x.error });
    if (!e.brevoOk && e.brevoError) itens.push({ nome: 'DKIM de envio', estado: 'falhou', detalhe: pub(e.brevoError) });
    // Como na compra do domínio: além do DNS, o domínio tem de estar autenticado na Brevo e ter o remetente principal (geral@),
    // senão a Brevo aceita o e-mail mas recusa o envio ("sender not valid"). Antes só se punham os registos e nada disto se via.
    if (e.brevoOk) {
      itens.push(e.verified
        ? { nome: 'Domínio de envio', estado: 'certo', detalhe: 'autenticado' }
        : { nome: 'Domínio de envio', estado: 'pendente', detalhe: 'verificação pedida; confirma-se sozinha quando o DNS propagar' });
      // geral@ (o mesmo da compra) e noreply@ (de onde os sites e as notificações do domínio costumam enviar)
      for (const caixa of ['geral', 'noreply']) {
        const rem = await ensureBrevoSender(`${caixa}@${d}`, d);
        itens.push(rem.ok
          ? { nome: 'Remetente de envio', estado: rem.alreadyExisted ? 'certo' : 'novo', detalhe: `${caixa}@${d}` }
          : { nome: 'Remetente de envio', estado: 'falhou', detalhe: pub(rem.error) });
      }
    }
    const dkim = await dkimDoServidor(conta, d);
    if (!dkim) itens.push({ nome: 'DKIM do servidor', estado: 'falhou', detalhe: 'não foi possível criar a chave' });
    else {
      // uma só chave por nome: se já havia outra (chave antiga), troca-se em vez de ficar com duas
      const nome = 'mail._domainkey' + (d === zona ? '' : '.' + d.slice(0, -(zona.length + 1)));
      const antiga = (await lerZona()).find((x) => x.type === 'TXT' && x.name === nome);
      const x =
        antiga && antiga.content === dkim
          ? { ok: true, action: 'skipped' as string | undefined, error: undefined as string | undefined }
          : antiga
            ? { ...(await mudarRegisto(antiga.id, { type: 'TXT', name: nome, content: dkim })), action: 'updated' as string | undefined }
            : await criarRegisto({ type: 'TXT', name: nome, content: dkim, ttl: 3600 });
      itens.push({ nome: 'DKIM do servidor', estado: !x.ok ? 'falhou' : x.action === 'skipped' ? 'certo' : 'novo', detalhe: !x.ok ? pub(x.error) : x.error });
    }
    // webmail.<domínio> → este servidor: o endereço do Roundcube de quem tem o site noutro sítio (ex.: Vercel), onde
    // <domínio>/webmail não existe (aamihe.com e entrecamposblog.com davam 404 — Silva, 06/11/2026). Sem proxy: o
    // webmail tem o seu certificado aqui. Vale também para os domínios com o site neste servidor (fica como está se já certo).
    const mailDoDominio = srv.mail[conta]?.[d];
    let sslWebmail = (mailDoDominio?.SSL || 'no').toLowerCase() === 'yes' && (mailDoDominio?.LETSENCRYPT || 'no').toLowerCase() === 'yes';
    const nomeWm = d === zona ? 'webmail' : 'webmail.' + d.slice(0, -(zona.length + 1));
    const rotuloWm = 'A webmail.' + d;
    const ipWm = (w?.IP || getServerHost()).trim();
    const doWm = (await lerZona()).filter((x) => x.name === nomeWm && ['A', 'AAAA', 'CNAME'].includes(x.type));
    if (doWm.some((x) => (x.type === 'A' && x.content === ipWm) || x.type === 'CNAME')) {
      itens.push({ nome: rotuloWm, estado: 'certo' });
    } else {
      const aWm = doWm.find((x) => x.type === 'A');
      const xWm = aWm
        ? await mudarRegisto(aWm.id, { type: 'A', name: nomeWm, content: ipWm })
        : await criarRegisto({ type: 'A', name: nomeWm, content: ipWm, proxied: false });
      itens.push({ nome: rotuloWm, estado: xWm.ok ? 'novo' : 'falhou', detalhe: xWm.ok ? '→ ' + ipWm : pub(xWm.error) });
      // registo novo: pede já o certificado do e-mail (mail.<domínio> e webmail.<domínio>), para o endereço abrir com https
      if (xWm.ok) {
        const ssl = await semDemorarDemais(hestia.issueMailLetsEncrypt(conta, d), 25_000).catch((e: unknown) => ({ ok: false as const, error: e instanceof Error ? e.message : 'erro' }));
        if (!ssl.ok) itens.push({ nome: 'SSL do e-mail', estado: 'falhou', detalhe: pub('error' in ssl ? ssl.error : undefined) });
        else if ('aviso' in ssl) itens.push({ nome: 'SSL do e-mail', estado: 'pendente', detalhe: 'pedido em curso; o DNS novo pode demorar uns minutos — volte a reprocessar se não ficar' });
        else {
          itens.push({ nome: 'SSL do e-mail', estado: 'novo', detalhe: 'certificado pedido' });
          sslWebmail = true;
        }
      }
    }
    // Site na Vercel: <domínio>/webmail não existe lá — põe a regra no vercel.json do site (ver webmail-vercel.ts), sem ninguém fundir à mão.
    // Aponta para webmail.<domínio> se esse nome já tem SSL; senão para o webmail do painel, que abre sempre.
    if ((await alojamentoVercelPublico(d)) === true) {
      const painel = (process.env.NEXT_PUBLIC_SITE_URL || 'https://visualdesignmoz.com').replace(/\/+$/, '').replace(/^https?:\/\//, '');
      const destino = sslWebmail ? `https://webmail.${d}/` : `https://webmail.${painel.replace(/^www\./, '')}/`;
      const r = await garantirWebmailNaVercel(d, destino).catch((e: unknown) => ({ estado: 'falhou' as const, detalhe: e instanceof Error ? e.message : 'erro' }));
      itens.push({ nome: `/webmail em ${d}`, estado: r.estado, detalhe: r.estado === 'falhou' ? pub(r.detalhe) : r.detalhe });
    }
  }
  // O DNS só vale se o registador apontar para quem o serve: Cloudflare, ou os ns do próprio servidor (que copiam a
  // Cloudflare). Só se mudam sozinhos os nameservers de um domínio na Dynadot que ainda está nos nameservers de
  // estacionamento dela (não tem DNS de ninguém para estragar); com DNS noutro sítio (Google, Vercel, outro registador…)
  // o painel não toca — diz o que fazer.
  const ns = await nameservers(zona);
  // os nossos são só os do servidor (ns1..ns4.visualdesignmoz.com): antes bastava começar por "ns1.", e o ns1.ibspark.com (ou o de qualquer
  // outro) passava por nosso e o DNS dava-se como certo quando está noutro sítio
  const nossos = ns.length > 0 && ns.every((x) => /^ns[1-9]\.visualdesignmoz\.com$/i.test(x));
  if (d === zona) {
    if (usaNameserversCloudflare(ns) || nossos) itens.push({ nome: 'Nameservers', estado: 'certo', detalhe: ns.join(', ') });
    else {
      const parqueados = ns.length === 0 || ns.every((x) => /dynadot|dyna-ns/.test(x));
      if (parqueados && nsDoCdn.length >= 2 && (await dynadotAPI.getDomainDetails(zona)).success) {
        const x = await dynadotAPI.setNameservers(zona, nsDoCdn);
        if (x.success) {
          nsGuardados.delete(zona);
          itens.push({ nome: 'Nameservers', estado: 'novo', detalhe: 'mudados no registador para ' + x.hosts.join(', ') });
        } else itens.push({ nome: 'Nameservers', estado: 'falhou', detalhe: admin ? 'Dynadot: ' + x.error : pub(x.error) });
      } else {
        itens.push({
          nome: 'Nameservers',
          estado: 'falhou',
          detalhe:
            'Os nameservers deste domínio são desconhecidos ou não apontam para o DNS deste servidor — mude os nameservers no registador para:\n' +
            (nsDoCdn.length ? nsDoCdn.map((x, k) => (k + 1) + ' - ' + x).join(';\n') + ' — ou para os do servidor:\n\n' : 'os do servidor:\n\n') +
            '1 - ' + VISUALDESIGN_TODOS_NS[0] + '\n2 - ' + VISUALDESIGN_TODOS_NS[1] + '\n\n3 - ' + VISUALDESIGN_TODOS_NS[2] + '\n4 - ' + VISUALDESIGN_TODOS_NS[3] +
            '\n\nDepois de alterar os nameservers, volte a reprocessar o DNS do seu domínio; a ativação é automática.',
        });
      }
    }
    // Zona parada ("moved"/"pending": o DNS esteve noutro sítio) com os nameservers públicos já na Cloudflare: pede-lhe logo a
    // verificação, para a zona voltar a ficar activa sem esperar pela ronda dela (o que se pôs acima passa então a valer)
    if (usaNameserversCloudflare(ns)) {
      const estadoZona = await getCloudflareZoneStatus(zid);
      if (estadoZona && estadoZona !== 'active') {
        const v = await requestCloudflareActivationCheck(zid);
        itens.push({ nome: 'Zona DNS', estado: 'pendente', detalhe: estadoZona + ' — ' + (v.ok ? 'verificação pedida; fica activa em poucos minutos' : 'a zona confirma-se sozinha dentro de algumas horas') });
      }
    }
  }
  if (!aqui) espelharNoServidor(zona);
  else if (d === zona) {
    const ns = await alinharNameservers(conta, zona).catch((e: unknown) => {
      itens.push({ nome: 'NS da zona', estado: 'falhou', detalhe: pub(e instanceof Error ? e.message : 'erro') });
      return null;
    });
    if (ns) itens.push({ nome: 'NS da zona', estado: 'novo', detalhe: 'iguais aos do registo: ' + ns });
  }
  // conferência no DNS público: o que ainda não chegou aparece a laranja (costuma propagar em minutos)
  if (temEmail) {
    for (const p of await conferirEmailDns(d, getServerHost())) itens.push({ nome: p, estado: 'pendente', detalhe: 'ainda não se vê no DNS público — pode demorar uns minutos a propagar' });
  }
  const novos = itens.filter((i) => i.estado === 'novo').length;
  const falhas = itens.filter((i) => i.estado === 'falhou').length;
  const pendentes = itens.filter((i) => i.estado === 'pendente').length;
  const aviso =
    'DNS reprocessado: ' + (novos ? novos + ' registo(s) posto(s) agora' : 'os registos já estavam certos') + (falhas ? '; ' + falhas + ' falharam' : '') + (pendentes ? '; ' + pendentes + ' a propagar' : '') + '.';
  return NextResponse.json({ ok: true, aviso, relatorio: itens });
}

/** Depois de uma alteração no CDN, a zona de reserva no servidor acompanha (deploy/vd-dns-sync.py). Não se espera por isto
 *  nem é o que publica o domínio: se o script não estiver instalado, não faz nada. */
function espelharNoServidor(zona: string) {
  if (!DOM.test(zona)) return;
  void executeServerCommand(`[ -x /usr/local/bin/vd-dns-sync ] && (/usr/local/bin/vd-dns-sync --dominio ${q(zona)} >/dev/null 2>&1 &) ; true`, { timeoutMs: 15_000 }).catch(() => null);
}

function secoes(out: string): Map<string, string> {
  const m = new Map<string, string>();
  let cur = '';
  for (const l of out.split('\n')) {
    if (l.startsWith('@@')) {
      cur = l.slice(2).trim();
      m.set(cur, '');
    } else if (cur) m.set(cur, m.get(cur) + l + '\n');
  }
  return m;
}
const json = <T,>(t: string | undefined, vazio: T): T => {
  try {
    return t && t.trim() ? (JSON.parse(t) as T) : vazio;
  } catch {
    return vazio;
  }
};
/** Linhas do bloco do VisualHost num ficheiro (.htaccess / .user.ini) */
const bloco = (txt: string, marca: string[]) => {
  const i = txt.indexOf(marca[0]);
  const j = txt.indexOf(marca[1]);
  return i >= 0 && j > i ? txt.slice(i + marca[0].length, j).split('\n').map((x) => x.trim()).filter(Boolean) : [];
};

// Qualquer falha inesperada volta com o motivo (antes o Next devolvia uma página de erro e o painel só mostrava
// "Erro a ler o servidor", sem se saber porquê — Silva, 15/10/2026)
export async function GET(req: NextRequest) {
  try {
    return await lerDominio(req);
  } catch (e) {
    console.error('[vhost/dominio GET]', e);
    const msg = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ erro: 'Não foi possível ler o domínio no servidor: ' + msg.slice(0, 200) }, { status: 500 });
  }
}

async function lerDominio(req: NextRequest) {
  const r = await sessao();
  if ('erro' in r) return r.erro;
  const conta = req.nextUrl.searchParams.get('conta') || '';
  const d = (req.nextUrl.searchParams.get('d') || '').toLowerCase();
  // ?so=dns: a página de DNS só precisa dos registos e dos nameservers
  const soDns = req.nextUrl.searchParams.get('so') === 'dns';
  const verCertificado = req.nextUrl.searchParams.get('certificado') === '1';
  const verHistoricoSsl = req.nextUrl.searchParams.get('historicoSsl') === '1';
  const srv = await lerServidor();
  const e = await verificar(r.s, conta, d, srv);
  if (e) return NextResponse.json({ erro: e }, { status: 403 });
  const w = srv.web[conta]?.[d];
  const raiz = (w?.DOCUMENT_ROOT || `/home/${conta}/web/${d}/public_html/`).replace(/\/+$/, '');
  if (!/^\/home\/[a-z0-9_.-]+\/web\/[a-z0-9.-]+\/public_html$/.test(raiz)) return NextResponse.json({ erro: 'Pasta do site inesperada.' }, { status: 500 });
  const zs = zonaServidor(conta, d, srv);
  const H = '/usr/local/hestia/bin';
  const site = w && !soDns;
  const subdominios = w && !soDns ? Object.keys(srv.web[conta] || {}).filter((nome) => DOM.test(nome) && nome.endsWith('.' + d)) : [];
  const linhas = [
    site ? `echo @@WEB; ${H}/v-list-web-domain ${conta} ${d} json` : '',
    site ? `echo @@SSL; ${H}/v-list-web-domain-ssl ${conta} ${d} json 2>/dev/null` : '',
    site ? `echo @@INI; cat ${q(raiz + '/.user.ini')} 2>/dev/null` : '',
    site ? `echo @@HT; cat ${q(raiz + '/.htaccess')} 2>/dev/null` : '',
    // a versão do PHP que o servidor usa quando o site está no modelo "padrão" (só leitura)
    site ? `echo @@PHPVER; php -r 'echo PHP_MAJOR_VERSION . "." . PHP_MINOR_VERSION;' 2>/dev/null; echo` : '',
    zs ? `echo @@DNS; ${H}/v-list-dns-records ${conta} ${zs} json` : '',
    ...(site ? subdominios.map((nome, i) => `echo @@SUBSSL${i}; ${H}/v-list-web-domain-ssl ${conta} ${nome} json 2>/dev/null`) : []),
  ].filter(Boolean);
  // ao mesmo tempo: o servidor (só se houver algo a ler lá), a Cloudflare e os nameservers públicos
  const [out, dnsCf, ns, siteVercel, subdominiosVercel] = await Promise.all([
    linhas.length ? executeServerCommand([...linhas, 'echo @@FIM'].join('; '), { timeoutMs: 30_000 }) : Promise.resolve(''),
    dnsCloudflare(d),
    nameservers(zonaDe(d)),
    alojamentoVercelPublico(d),
    Promise.all(subdominios.map((nome) => alojamentoVercelPublico(nome))),
  ]);
  const sec = secoes(out);

  // o CDN se for ele a publicar (ou se ainda se está a preparar); senão a zona do servidor, mesmo vazia
  let dns: DnsDominio = dnsCf;
  if (dns.fonte === 'cloudflare') dns = { ...dns, cloudflareAutoritativa: usaNameserversCloudflare(ns) };
  if (dns.fonte !== 'cloudflare' && (zs || nsSaoDoServidor(ns))) {
    const regs = json<Record<string, Record<string, string>>>(sec.get('DNS'), {});
    dns = { fonte: 'hestia', zona: zs || zonaDe(d), registos: Object.entries(regs).map(([id, x]) => ({ id, nome: x.RECORD || '@', tipo: (x.TYPE || '').toUpperCase(), valor: x.VALUE || '', ttl: Number(x.TTL) || 14400, prio: x.PRIORITY || undefined })) };
  }
  if (soDns) return NextResponse.json({ dns, ns, siteVercel }, { headers: { 'Cache-Control': 'no-store' } });

  const web = (Object.values(json<Record<string, Record<string, string>>>(sec.get('WEB'), {}))[0] || {}) as Record<string, string>;
  const ssl = (Object.values(json<Record<string, Record<string, string>>>(sec.get('SSL'), {}))[0] || {}) as Record<string, string>;
  const dadosSubdominios = subdominios.map((nome, i) => {
    const certificado = (Object.values(json<Record<string, Record<string, string>>>(sec.get(`SUBSSL${i}`), {}))[0] || {}) as Record<string, string>;
    const dominioWeb = srv.web[conta]?.[nome] || {};
    return {
      nome,
      aliases: String(dominioWeb.ALIAS || '').split(',').map((alias) => alias.trim().toLowerCase()).filter(Boolean),
      sslAtivo: (certificado.SSL || dominioWeb.SSL || 'no').toLowerCase() === 'yes',
      renovacaoAutomatica: (certificado.LETSENCRYPT || dominioWeb.LETSENCRYPT || 'no').toLowerCase() === 'yes',
      temEmail: !!srv.mail[conta]?.[nome],
      emailSsl: (srv.mail[conta]?.[nome]?.SSL || 'no').toLowerCase() === 'yes',
      siteVercel: subdominiosVercel[i],
      certificado: certificado.SUBJECT || certificado.NOT_AFTER
        ? {
            para: certificado.SUBJECT || '',
            nomes: String(certificado.ALIASES || '').split(/[ ,]+/).filter(Boolean),
            desde: certificado.NOT_BEFORE || '',
            ate: certificado.NOT_AFTER || '',
            emissor: certificado.ISSUER || '',
          }
        : null,
    };
  });
  if (verCertificado) {
    if (!w || (web.SSL || 'no').toLowerCase() !== 'yes') {
      return NextResponse.json({ erro: 'Este domínio não tem certificado SSL instalado.' }, { status: 404 });
    }
    const crtPath = `/home/${conta}/conf/web/${d}/ssl/${d}.crt`;
    const caPath = `/home/${conta}/conf/web/${d}/ssl/${d}.ca`;
    const ficheiros = secoes(
      await executeServerCommand(
        `[ -s ${q(crtPath)} ] || { echo @@ERRO; exit 0; }; openssl x509 -in ${q(crtPath)} -noout >/dev/null 2>&1 || { echo @@ERRO; exit 0; }; ` +
          `echo @@CERT; cat ${q(crtPath)}; echo; echo @@CADEIA; [ ! -s ${q(caPath)} ] || cat ${q(caPath)}`,
        { timeoutMs: 20_000 },
      ),
    );
    const pem = ficheiros.get('CERT')?.trim() || '';
    if (!pem) return NextResponse.json({ erro: 'O certificado instalado não pôde ser lido.' }, { status: 404 });
    try {
      const certificado = new X509Certificate(pem);
      const nomes = (certificado.subjectAltName || '')
        .split(/,\s*/)
        .map((nome) => nome.replace(/^DNS:/, '').trim())
        .filter((nome) => nome && !nome.includes(':'));
      return NextResponse.json(
        {
          certificado: pem,
          cadeia: ficheiros.get('CADEIA')?.trim() || '',
          emissor: certificado.issuer,
          sujeito: certificado.subject,
          nomes,
          desde: certificado.validFrom,
          ate: certificado.validTo,
          impressaoDigital: certificado.fingerprint256,
          tipoChave: certificado.publicKey.asymmetricKeyType || '',
        },
        { headers: { 'Cache-Control': 'no-store' } },
      );
    } catch {
      return NextResponse.json({ erro: 'O certificado instalado não é válido.' }, { status: 500 });
    }
  }
  if (verHistoricoSsl) {
    if (!w) return NextResponse.json({ erro: 'Este domínio não tem site.' }, { status: 404 });
    const out = await executeServerCommand(
      `grep -F -- ${q(d)} /var/log/hestia/system.log 2>/dev/null | ` +
        `grep -E 'v-(add|delete|change)-(letsencrypt-domain|web-domain-ssl(cert)?)([[:space:]]|$)' | tail -n 50 || true`,
      { timeoutMs: 20_000 },
    );
    const historico = out
      .split('\n')
      .map((linha) => {
        const m = linha.match(/^(\S+\s+\S+)\s+(v-[a-z0-9-]+)\s+(.*)$/);
        if (!m) return null;
        const [, data, comando] = m;
        const acoes: Record<string, string> = {
          'v-add-letsencrypt-domain': 'Pedido de emissão SSL',
          'v-delete-letsencrypt-domain': 'Remoção de certificado SSL',
          'v-add-web-domain-ssl': 'Instalação de certificado',
          'v-change-web-domain-sslcert': 'Substituição de certificado',
          'v-delete-web-domain-ssl': 'Remoção de certificado',
        };
        const acao = acoes[comando];
        return acao ? { data, comando, acao } : null;
      })
      .filter((item): item is { data: string; comando: string; acao: string } => item !== null)
      .reverse();
    return NextResponse.json({ historico }, { headers: { 'Cache-Control': 'no-store' } });
  }
  return NextResponse.json(
    {
      redirecionamento: web.REDIRECT ? { url: web.REDIRECT, codigo: web.REDIRECT_CODE || '301' } : null,
      sslForcado: (web.SSL_FORCE || 'no') === 'yes',
      sslAtivo: (web.SSL || 'no').toLowerCase() === 'yes',
      renovacaoAutomatica: (web.LETSENCRYPT || 'no').toLowerCase() === 'yes',
      hsts: (web.SSL_HSTS || 'no') === 'yes',
      modelo: web.TPL || '',
      backend: web.BACKEND || '',
      certificado: ssl.SUBJECT || ssl.NOT_AFTER ? { para: ssl.SUBJECT || '', nomes: (ssl.ALIASES || '').split(/[ ,]+/).filter(Boolean), desde: ssl.NOT_BEFORE || '', ate: ssl.NOT_AFTER || '', emissor: ssl.ISSUER || '' } : null,
      dns,
      ns,
      siteVercel,
      subdominios: dadosSubdominios,
      phpPadrao: /^\d+\.\d+$/.test((sec.get('PHPVER') || '').trim()) ? (sec.get('PHPVER') || '').trim() : '',
      php: bloco(sec.get('INI') || '', MARCA_INI).map((l) => {
        const [k, ...v] = l.split('=');
        return { k: k.trim(), v: v.join('=').trim() };
      }),
      htaccess: bloco(sec.get('HT') || '', MARCA_HT),
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}

type Corpo = {
  acao: string;
  conta: string;
  dominio: string;
  [k: string]: unknown;
};

/** Reescreve o bloco do VisualHost num ficheiro do site (cria o ficheiro se faltar), com o dono da conta */
async function escreverBloco(conta: string, ficheiro: string, marca: string[], linhas: string[]) {
  // Lido e escrito como o dono da conta, nunca root + chown: a pasta é do cliente e uma ligação simbólica lá posta
  // faria o root ler ou mudar o dono de um ficheiro do sistema
  // sem a marca no fim a leitura falhou, e o texto do erro não pode ser gravado como conteúdo (aconteceu em .htaccess)
  const lido = await executeServerCommand(`sudo -u ${conta} sh -c 'if [ -e "$1" ]; then cat -- "$1"; fi && echo @@VH-LIDO@@;' _ ${q(ficheiro)}`, { timeoutMs: 20_000 });
  if (!lido.endsWith('@@VH-LIDO@@')) throw new Error('Não foi possível ler o ficheiro do site.');
  const atual = lido.slice(0, -'@@VH-LIDO@@'.length);
  const i = atual.indexOf(marca[0]);
  const j = atual.indexOf(marca[1]);
  const fora = i >= 0 && j > i ? atual.slice(0, i) + atual.slice(j + marca[1].length) : atual;
  const novo = (linhas.length ? [marca[0], ...linhas, marca[1], ''].join('\n') : '') + fora.replace(/^\n+/, '');
  await executeServerCommand(`echo ${b64(novo)} | base64 -d | sudo -u ${conta} sh -c 'cat > "$1.vhost-tmp" && mv -f -- "$1.vhost-tmp" "$1"' _ ${q(ficheiro)}`, { timeoutMs: 20_000 });
}

const linhaLimpa = (v: unknown) => String(v ?? '').replace(/[\r\n]/g, ' ').trim();

/** Domínios que nunca se apagam daqui: o próprio painel, o site de produção e o projecto de defesa do Silva (basededadosagro.com) */
const PROTEGIDOS = new Set(['visualdesignmoz.com', 'www.visualdesignmoz.com', 'host.visualdesignmoz.com', 'basededadosagro.com', 'www.basededadosagro.com']);

/** O que é só deste site e se apaga com ele (popup "Apagar", Silva, 26/10/2026). A base de dados vem do wp-config.php do site (DB_NAME) e só conta se
 *  mais nenhum site da conta a usar; os agendamentos (crons) são os que apontam para a pasta dele. Lê-se ANTES de apagar o site (o wp-config.php vai com ele).
 *  Nunca se apaga o que não se consegue ligar a este site. */
async function dadosSoDoSite(conta: string, d: string, srv: LeituraServidor): Promise<{ bases: string[]; crons: string[]; aviso: string }> {
  const base = `/home/${conta}/web/${d}`;
  const lido = await executeServerCommand(`grep -m1 -E "DB_NAME" ${q(base + '/public_html/wp-config.php')} 2>/dev/null`, { timeoutMs: 15_000 }).catch(() => '');
  const nome = lido.match(/DB_NAME['"]\s*,\s*['"]([A-Za-z0-9_]+)['"]/)?.[1] || '';
  const bases: string[] = [];
  let aviso = '';
  if (!nome) aviso = 'A base de dados não foi apagada: não se encontrou qual é a deste site (não é WordPress).';
  else if (!srv.db[conta]?.[nome]) aviso = `A base ${nome} já não existe no servidor.`;
  else {
    const usos = Number((await executeServerCommand(`grep -lF -- ${q(nome)} /home/${conta}/web/*/public_html/wp-config.php 2>/dev/null | wc -l`, { timeoutMs: 15_000 }).catch(() => '9')).trim()) || 9;
    if (usos > 1) aviso = `A base ${nome} também é usada por outro site da conta: não foi apagada.`;
    else bases.push(nome);
  }
  const lista = await executeServerCommand(`/usr/local/hestia/bin/v-list-cron-jobs ${q(conta)} plain 2>/dev/null | awk -F'\t' '{print $1"\t"$7}'`, { timeoutMs: 15_000 }).catch(() => '');
  const crons = lista
    .split('\n')
    .map((l) => l.split('\t'))
    .filter(([id, cmd]) => /^\d+$/.test(id || '') && !!cmd && (cmd.includes(`/web/${d}/`) || cmd.includes(`wp-cron-${d}.lock`)))
    .map(([id]) => id);
  return { bases, crons, aviso };
}

async function tratarPedido(req: NextRequest) {
  const r = await sessao();
  if ('erro' in r) return r.erro;
  const admin = r.s.role === 'admin';
  const pub = (m?: string, quando = 'o servidor recusou') => mensagemPublica(m, admin, quando);
  let c: Corpo;
  try {
    c = (await req.json()) as Corpo;
  } catch {
    return NextResponse.json({ erro: 'Pedido inválido.' }, { status: 400 });
  }
  const conta = String(c.conta || '');
  const d = String(c.dominio || '').toLowerCase();
  let srv = await lerServidor();
  // a releitura forçada garante que um domínio acabado de criar já aparece; se o servidor demorar a responder, vale a leitura que já havia
  if (c.acao === 'dominio-apagar') srv = await lerServidor(true).catch(() => srv);
  // `esquecer`: a alteração muda a lista de contas/domínios (os registos de DNS não mudam)
  const resposta = async (p: Promise<{ ok: boolean; error?: string; aviso?: string }> | { ok: boolean; error?: string; aviso?: string }, esquecer = true) => {
    const x = await p;
    if ((x.ok || c.acao === 'dominio-apagar') && esquecer) esquecerLeitura();
    return NextResponse.json(x.ok ? { ok: true, ...(x.aviso ? { aviso: x.aviso } : {}) } : { erro: pub(x.error, 'O servidor recusou o pedido. Tente de novo; se continuar, contacte o suporte.') }, { status: x.ok ? 200 : 400 });
  };
  const call = async (cmd: string, args: string[]) => {
    const x = await hestiaCall(cmd, args);
    return { ok: x.ok, error: x.error };
  };
  // Apagar o site vai sempre primeiro para a lixeira (Admin › Lixeira): se a cópia falhar, não se apaga. `bases` = as bases de dados
  // que vão ser apagadas com o site (ficam guardadas em .sql.gz na lixeira).
  const apagarSite = async (bases: string[] = []) => {
    const copia = await arquivarSite(conta, d, 'Apagar site (painel)', await snapshotPainel({ dominio: d }), bases);
    if (!copia.ok) return { ok: false, error: copia.error };
    return call('v-delete-web-domain', [conta, d]);
  };

  // Criar domínio: a conta tem de ser visível; o domínio ainda não existe
  if (c.acao === 'dominio-criar' || c.acao === 'subdominio-criar') {
    if (!CONTA.test(conta)) return NextResponse.json({ erro: 'Conta inválida.' }, { status: 400 });
    const dados = montarDados(srv, await lerRegisto(), r.s);
    if (!dados.contas[conta]) return NextResponse.json({ erro: 'Conta fora do seu painel.' }, { status: 403 });
    const novo = c.acao === 'subdominio-criar' ? `${linhaLimpa(c.sub).toLowerCase()}.${d}` : d;
    if (!DOM.test(novo)) return NextResponse.json({ erro: 'Nome inválido. Sem maiúsculas, www ou http://.' }, { status: 400 });
    if (c.acao === 'subdominio-criar' && !srv.web[conta]?.[d]) return NextResponse.json({ erro: 'O domínio principal não é desta conta.' }, { status: 403 });
    for (const [u, w] of Object.entries(srv.web)) if (w[novo]) return NextResponse.json({ erro: 'Esse domínio já existe no servidor' + (u === conta ? ' nesta conta.' : '.') }, { status: 400 });
    // só o site no Hestia (sem mexer no DNS da Cloudflare); certificado se pedido
    // o subdomínio já aparece na lista (A processar SSL…) enquanto o servidor o cria
    if (c.acao === 'subdominio-criar' && c.ssl) marcarSslPendente(novo, conta);
    const x = await call('v-add-web-domain', [conta, novo]);
    if (!x.ok && c.acao === 'subdominio-criar') limparSslPendente(novo);
    // Endereço "atrás" também marcado (pedido do Silva, 13/10/2026): o subdomínio "loja" passa a usar a pasta
    // public_html/loja do domínio principal, por isso abre em loja.dominio.com e em dominio.com/loja. Só "à frente":
    // fica com pasta própria, em separado (o normal do Hestia).
    if (x.ok && c.acao === 'subdominio-criar' && c.pasta) {
      const sub = linhaLimpa(c.sub).toLowerCase();
      const pasta = `/home/${conta}/web/${d}/public_html/${sub}`;
      await hestiaCall('v-add-fs-directory', [conta, pasta]).catch(() => null); // se já existir, fica como está
      const y = await call('v-change-web-domain-docroot', [conta, novo, d, '/' + sub]);
      if (!y.ok) {
        esquecerLeitura();
        return NextResponse.json({ erro: 'O subdomínio foi criado, mas ficou com pasta própria: o servidor não aceitou usar ' + d + '/' + sub + ' (' + pub(y.error, 'erro') + ').' }, { status: 502 });
      }
    }
    // Subdomínio: o A na zona do domínio pai (sem ele o endereço não abre e o Let's Encrypt falha — "DNS record … doesn't
    // exist") e o certificado por trás: o pedido responde já e a lista mostra o subdomínio com "A processar SSL…" (Silva,
    // 20/10/2026).
    let aviso = '';
    if (x.ok && c.acao === 'subdominio-criar') {
      const falhaDns = await garantirDnsSubdominio(novo, 0);
      if (falhaDns) aviso = 'Subdomínio ' + novo + ' criado, mas o endereço ainda não abre: o DNS não foi criado (' + falhaDns + '). Crie o registo A em DNS.';
      else if (c.ssl) {
        aviso = 'Subdomínio ' + novo + ' criado. A processar o certificado SSL…';
        emitirSslPorTras(conta, novo, 6000);
      }
    } else if (x.ok && c.ssl) {
      agendarSslImediato(conta, novo); // pede o certificado logo que o domínio resolver (com o reload do nginx: vale logo)
    }
    // webmail em https://<domínio>/webmail (antes ficava por pôr à mão em cada domínio novo)
    if (x.ok && !(await instalarWebmail(conta, novo))) {
      esquecerLeitura();
      return NextResponse.json({ erro: 'O domínio foi criado, mas a regra do webmail não foi posta (o nginx recusou).' }, { status: 502 });
    }
    if (x.ok && aviso) {
      esquecerLeitura();
      return NextResponse.json({ ok: true, aviso });
    }
    return resposta(x);
  }

  if (c.acao === 'dominio-apagar') {
    if (!CONTA.test(conta) || !DOM.test(d)) return NextResponse.json({ erro: 'Conta ou domínio inválido.' }, { status: 400 });
    const dados = montarDados(srv, await lerRegisto(), r.s);
    if (!dados.contas[conta]) return NextResponse.json({ erro: 'Conta fora do seu painel.' }, { status: 403 });
    if (!srv.web[conta]?.[d] && !srv.mail[conta]?.[d]) {
      esquecerLeitura();
      return NextResponse.json({ erro: 'Este domínio já não existe no servidor. A lista foi actualizada.' }, { status: 409 });
    }
  }

  // Eliminar o site de uma conta de vez, sem deixar nada (Silva, 20/10/2026, "Sites das contas"): o site com os ficheiros, o
  // certificado e as contas FTP, o domínio de e-mail com todas as caixas, a zona DNS do Hestia e o A do endereço (e do www)
  // na Cloudflare. Só o administrador. Ficam de fora: as bases de dados da conta, a zona da Cloudflare de um domínio principal
  // e o registo do domínio (esses não são do site).
  // Cada conta apaga os SEUS domínios (e o revendedor os dos seus clientes): `verificar` confirma que a conta é do painel de quem pede e que o domínio é dela.
  // Só o administrador apaga de qualquer conta (é o que a página "Sites das contas" faz).
  if (c.acao === 'dominio-eliminar-tudo') {
    if (!CONTA.test(conta) || !DOM.test(d)) return NextResponse.json({ erro: 'Conta ou domínio inválido.' }, { status: 400 });
    if (r.s.role !== 'admin') {
      const fora = await verificar(r.s, conta, d, srv);
      if (fora) return NextResponse.json({ erro: fora }, { status: 403 });
    }
    // o próprio painel, o site de produção e o projecto de defesa nunca se eliminam daqui
    if (PROTEGIDOS.has(d) || d === String(getServerHost() || '').toLowerCase()) return NextResponse.json({ erro: d + ' é do próprio painel e dos sites da Visual Design: não se elimina daqui.' }, { status: 403 });
    const temWeb = !!srv.web[conta]?.[d];
    const temMail = !!srv.mail[conta]?.[d];
    const temDns = !!srv.dns[conta]?.[d];
    if (!temWeb && !temMail && !temDns) {
      esquecerLeitura();
      return NextResponse.json({ erro: 'Este site já não existe no servidor. A lista foi actualizada.' }, { status: 409 });
    }
    // com `bd`: também a base de dados do site e os agendamentos dele (lidos antes, o wp-config.php vai com o site)
    const dados = c.bd === true && temWeb ? await dadosSoDoSite(conta, d, srv) : null;
    const feitos: string[] = [];
    const falhas: string[] = [];
    const passo = async (nome: string, p: Promise<{ ok: boolean; error?: string }>) => {
      const x = await p.catch((err: unknown) => ({ ok: false, error: err instanceof Error ? err.message : 'erro' }));
      (x.ok ? feitos : falhas).push(x.ok ? nome : nome + ' (' + pub(x.error, 'erro') + ')');
    };
    if (temWeb) await passo('site e ficheiros', apagarSite(dados?.bases || []));
    if (dados && !falhas.length) {
      for (const b of dados.bases) await passo('base de dados ' + b, call('v-delete-database', [conta, b]));
      for (const id of dados.crons) await passo('agendamento ' + id, call('v-delete-cron-job', [conta, id]));
    }
    if (temMail) await passo('e-mail e caixas', call('v-delete-mail-domain', [conta, d]));
    if (temDns) await passo('zona DNS', call('v-delete-dns-domain', [conta, d]));
    await passo('DNS do domínio', deleteHostARecord(d));
    await passo('DNS do www', deleteHostARecord('www.' + d));
    esquecerLeitura();
    if (falhas.length) return NextResponse.json({ erro: 'Não ficou tudo eliminado. Feito: ' + (feitos.join(', ') || 'nada') + '. Falhou: ' + falhas.join('; ') + '.' }, { status: 502 });
    return NextResponse.json({ ok: true, ...(dados?.aviso ? { aviso: 'Eliminado. ' + dados.aviso } : {}) });
  }

  const e = await verificar(r.s, conta, d, srv);
  if (e) return NextResponse.json({ erro: e }, { status: 403 });

  // Só o endereço "atrás" (dominio.com/loja): uma pasta no site principal, sem subdomínio (pedido do Silva, 13/10/2026).
  // A pasta leva um ficheiro escondido (.vhost-subpasta) que a marca como criada pelo painel: é por ele que a lista de
  // Subdomínios a mostra com o endereço, e só essas se apagam daqui (Silva, 20/10/2026).
  if (c.acao === 'subpasta-criar' || c.acao === 'subpasta-apagar') {
    const sub = linhaLimpa(c.sub).toLowerCase();
    if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/.test(sub)) return NextResponse.json({ erro: 'Nome inválido: letras, números e hífen.' }, { status: 400 });
    if (!srv.web[conta]?.[d]) return NextResponse.json({ erro: 'Este domínio não tem site.' }, { status: 400 });
    const pasta = `/home/${conta}/web/${d}/public_html/${sub}`;
    const marca = pasta + '/.vhost-subpasta';
    if (c.acao === 'subpasta-criar') {
      if (['wp-admin', 'wp-content', 'wp-includes', 'cgi-bin'].includes(sub)) return NextResponse.json({ erro: 'Esse nome é de uma pasta do site.' }, { status: 400 });
      // uma pasta vazia que já existe (criada pelo painel antes de haver marca) adopta-se: só leva a marca
      const existe = await executeServerCommand(
        `if [ ! -e ${q(pasta)} ]; then echo NAO; elif [ -d ${q(pasta)} ] && [ -z "$(ls -A ${q(pasta)})" ]; then echo VAZIA; else echo SIM; fi`,
        { timeoutMs: 20_000 },
      ).catch(() => 'ERRO');
      if (/SIM/.test(existe)) return NextResponse.json({ erro: 'Já existe uma pasta ' + sub + ' neste site, com ficheiros dentro.' }, { status: 400 });
      if (!/NAO|VAZIA/.test(existe)) return NextResponse.json({ erro: 'Não foi possível confirmar o servidor. Nada foi criado.' }, { status: 502 });
      if (/NAO/.test(existe)) {
        const x = await call('v-add-fs-directory', [conta, pasta]);
        if (!x.ok) return resposta(x);
      }
      return resposta(call('v-add-fs-file', [conta, marca]));
    }
    const marcada = await executeServerCommand(`[ -f ${q(marca)} ] && echo SIM || echo NAO`, { timeoutMs: 20_000 }).catch(() => 'ERRO');
    if (!/SIM/.test(marcada)) return NextResponse.json({ erro: 'Esta pasta não foi criada pelo painel: não se apaga daqui.' }, { status: 403 });
    return resposta(call('v-delete-fs-directory', [conta, pasta]));
  }
  const w = srv.web[conta]?.[d];
  const raiz = (w?.DOCUMENT_ROOT || `/home/${conta}/web/${d}/public_html/`).replace(/\/+$/, '');

  switch (c.acao) {
    case 'dominio-nome': {
      if (!w) return NextResponse.json({ erro: 'Só se muda o nome de domínios com site.' }, { status: 400 });
      const novo = linhaLimpa(c.novo).toLowerCase().replace(/^www\./, '');
      if (!DOM.test(novo)) return NextResponse.json({ erro: 'Nome novo inválido.' }, { status: 400 });
      for (const ws of Object.values(srv.web)) if (ws[novo]) return NextResponse.json({ erro: 'Esse domínio já existe no servidor.' }, { status: 400 });
      return resposta(call('v-change-web-domain-name', [conta, d, novo, 'yes']));
    }
    case 'ssl-proprio': {
      // certificado próprio colado no painel: ficheiros <domínio>.crt/.key/.ca numa pasta temporária, depois o Hestia
      if (!w) return NextResponse.json({ erro: 'Este domínio não tem site.' }, { status: 400 });
      const crt = String(c.crt || '').trim();
      const key = String(c.key || '').trim();
      const ca = String(c.ca || '').trim();
      if (!/^-----BEGIN CERTIFICATE-----[\s\S]+-----END CERTIFICATE-----$/.test(crt) || !/^-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]+-----END [A-Z ]*PRIVATE KEY-----$/.test(key)) return NextResponse.json({ erro: 'Cole o certificado e a chave privada completos (com as linhas BEGIN/END).' }, { status: 400 });
      const dir = `/tmp/vhost-ssl-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const fich = [`${d}.crt`, crt, `${d}.key`, key, ...(ca ? [`${d}.ca`, ca] : [])];
      const escrever = [];
      for (let i = 0; i < fich.length; i += 2) escrever.push(`echo ${b64(fich[i + 1] + '\n')} | base64 -d > ${q(dir + '/' + fich[i])}`);
      await executeServerCommand(`umask 077 && mkdir -p ${q(dir)} && ${escrever.join(' && ')}`, { timeoutMs: 20_000 });
      const temSsl = (w.SSL || 'no').toLowerCase() === 'yes';
      const x = await call(temSsl ? 'v-change-web-domain-sslcert' : 'v-add-web-domain-ssl', [conta, d, dir, ...(temSsl ? [] : ['same']), 'yes']);
      await executeServerCommand(`rm -rf ${q(dir)}`, { timeoutMs: 20_000 }).catch(() => '');
      return resposta(x);
    }
    case 'dominio-apagar': {
      if (PROTEGIDOS.has(d)) return NextResponse.json({ erro: d + ' é do próprio painel e dos sites da Visual Design: não se apaga daqui.' }, { status: 403 });
      const modo = String(c.modo || 'site');
      // "Só o site" (por defeito): o site e os ficheiros; ficam o e-mail, o DNS e as bases de dados. "O site e a base de dados": também a base e os crons do
      // site. Quem pode apagar o domínio (a conta dele, o revendedor, o administrador) já foi confirmado por `verificar`, acima.
      if (modo === 'site-bd') {
        if (!w) return NextResponse.json({ erro: 'Este domínio não tem site.' }, { status: 400 });
        const dados = await dadosSoDoSite(conta, d, srv);
        const site = await apagarSite(dados.bases);
        if (!site.ok) {
          esquecerLeitura();
          return NextResponse.json({ erro: 'Não foi possível apagar o site (a base de dados ficou como estava): ' + pub(site.error) }, { status: 400 });
        }
        const feitos = ['site e ficheiros'];
        const falhas: string[] = [];
        for (const b of dados.bases) {
          const x = await call('v-delete-database', [conta, b]);
          (x.ok ? feitos : falhas).push(x.ok ? 'base de dados ' + b : 'base de dados ' + b + ' (' + pub(x.error, 'erro') + ')');
        }
        for (const id of dados.crons) {
          const x = await call('v-delete-cron-job', [conta, id]);
          (x.ok ? feitos : falhas).push(x.ok ? 'agendamento ' + id : 'agendamento ' + id + ' (' + pub(x.error, 'erro') + ')');
        }
        esquecerLeitura();
        if (falhas.length) return NextResponse.json({ erro: 'O site foi apagado, mas algo ficou: ' + falhas.join('; ') + '.' }, { status: 502 });
        return NextResponse.json({ ok: true, aviso: 'Apagado: ' + feitos.join(', ') + '. O e-mail e o DNS ficam.' + (dados.aviso ? ' ' + dados.aviso : '') });
      }
      if (modo !== 'site') return NextResponse.json({ erro: 'Modo de apagar inválido.' }, { status: 400 });
      return resposta(w ? apagarSite() : call('v-delete-mail-domain', [conta, d]));
    }
    case 'dominio-suspender':
      return resposta(call('v-suspend-web-domain', [conta, d]));
    case 'dominio-reativar':
      return resposta(call('v-unsuspend-web-domain', [conta, d]));
    case 'alias-criar': {
      const a = linhaLimpa(c.alias).toLowerCase().replace(/^www\./, '');
      if (!DOM.test(a)) return NextResponse.json({ erro: 'Apontador inválido.' }, { status: 400 });
      return resposta(call('v-add-web-domain-alias', [conta, d, a]));
    }
    case 'alias-apagar':
      return resposta(call('v-delete-web-domain-alias', [conta, d, linhaLimpa(c.alias).toLowerCase()]));
    case 'ssl-le': {
      // Como no DirectAdmin: o domínio vai sempre; dos apontadores (www.…, etc.) só os que vierem marcados.
      // Sem `nomes` (pedido antigo) o Hestia decide como antes.
      if (!w) return NextResponse.json({ erro: 'Este domínio não tem site.' }, { status: 400 });
      // subdomínio sem registo no DNS (criado antes de o painel o pôr): cria-o primeiro, senão o Let's Encrypt recusa
      const falhaDns = await garantirDnsSubdominio(d);
      if (falhaDns) return NextResponse.json({ erro: 'O subdomínio não tem DNS e o painel não o conseguiu criar (' + falhaDns + '). Crie o registo A em DNS.' }, { status: 400 });
      if (!Array.isArray(c.nomes)) {
        marcarSslPendente(d, conta);
        const pedido = hestia.issueLetsEncrypt(conta, d);
        void pedido.finally(() => limparSslPendente(d)).catch(() => {});
        return resposta(semDemorarDemais(pedido));
      }
      const existentes = String(w.ALIAS || '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
      const nomes = [...new Set((c.nomes as unknown[]).map((x) => linhaLimpa(x).toLowerCase()))].filter((x) => x && x !== d);
      const fora = nomes.find((x) => !existentes.includes(x));
      if (fora) return NextResponse.json({ erro: fora + ' não é apontador deste domínio.' }, { status: 400 });
      return resposta(semDemorarDemais(hestia.issueLetsEncrypt(conta, d, nomes)));
    }
    case 'ssl-mail-le': {
      if (!w) return NextResponse.json({ erro: 'Este domínio não tem site.' }, { status: 400 });
      const m = srv.mail[conta]?.[d];
      if (!m) return NextResponse.json({ erro: 'O e-mail deste domínio não está alojado neste servidor.' }, { status: 400 });
      // Já tem o certificado grátis (renova-se sozinho): pedir outro falhava no Let's Encrypt ("finalize bad status
      // 403") e o painel mostrava erro com o SSL do e-mail a funcionar (Silva, 15/10/2026). Só se pede outro com `forcar`.
      if ((m.SSL || 'no').toLowerCase() === 'yes' && (m.LETSENCRYPT || 'no').toLowerCase() === 'yes' && !c.forcar)
        return NextResponse.json({ ok: true, aviso: 'O e-mail e o webmail de ' + d + ' já têm SSL válido (renova-se sozinho).' });
      return resposta(semDemorarDemais(hestia.issueMailLetsEncrypt(conta, d)));
    }
    case 'ssl-apagar': {
      // Cancelar o certificado: o Let's Encrypt sai com a renovação automática; um certificado próprio sai só ele
      if (!w) return NextResponse.json({ erro: 'Este domínio não tem site.' }, { status: 400 });
      if ((w.SSL || 'no').toLowerCase() !== 'yes') return NextResponse.json({ erro: 'Este domínio não tem certificado.' }, { status: 400 });
      const le = (w.LETSENCRYPT || 'no').toLowerCase() === 'yes';
      return resposta(call(le ? 'v-delete-letsencrypt-domain' : 'v-delete-web-domain-ssl', [conta, d, 'yes']));
    }
    case 'ssl-forcar':
      return resposta(call(c.ligar ? 'v-add-web-domain-ssl-force' : 'v-delete-web-domain-ssl-force', [conta, d]));
    case 'ftp-criar': {
      const user = linhaLimpa(c.user).toLowerCase();
      const pasta = linhaLimpa(c.pasta).replace(/^\/+|\/+$/g, '');
      if (!/^[a-z0-9_]{1,24}$/.test(user)) return NextResponse.json({ erro: 'Nome da conta FTP: letras, números e _.' }, { status: 400 });
      if (pasta.includes('..')) return NextResponse.json({ erro: 'Pasta inválida.' }, { status: 400 });
      if (String(c.senha || '').length < 8) return NextResponse.json({ erro: 'A palavra-passe precisa de pelo menos 8 caracteres.' }, { status: 400 });
      return resposta(hestia.addFtpAccount(conta, d, user, String(c.senha), pasta || undefined));
    }
    case 'ftp-apagar':
      return resposta(hestia.deleteFtpAccount(conta, d, linhaLimpa(c.user)));
    case 'ftp-senha':
      if (String(c.senha || '').length < 8) return NextResponse.json({ erro: 'A palavra-passe precisa de pelo menos 8 caracteres.' }, { status: 400 });
      return resposta(hestia.changeFtpPassword(conta, d, linhaLimpa(c.user), String(c.senha)));
    case 'bd-criar': {
      if (String(c.senha || '').length < 8) return NextResponse.json({ erro: 'A palavra-passe precisa de pelo menos 8 caracteres.' }, { status: 400 });
      const x = await hestia.createDatabase({ username: conta, dbNameSuffix: linhaLimpa(c.nome), dbUserSuffix: linhaLimpa(c.user || c.nome), password: String(c.senha) });
      return resposta(x);
    }
    case 'bd-apagar':
      return resposta(hestia.deleteDatabase(conta, linhaLimpa(c.nome)));
    case 'bd-senha':
      if (String(c.senha || '').length < 8) return NextResponse.json({ erro: 'A palavra-passe precisa de pelo menos 8 caracteres.' }, { status: 400 });
      return resposta(hestia.changeDatabasePassword(conta, linhaLimpa(c.nome), String(c.senha)));
    // DNS: grava-se onde o domínio está publicado (ver zonaCfQueManda)
    case 'dns-criar': {
      const tipo = linhaLimpa(c.tipo).toUpperCase();
      const nome = linhaLimpa(c.nome) || '@';
      const valor = linhaLimpa(c.valor);
      const ttl = Number(c.ttl) || 3600;
      if (!['A', 'AAAA', 'CNAME', 'MX', 'TXT', 'NS', 'SRV', 'CAA'].includes(tipo) || !valor) return NextResponse.json({ erro: 'Tipo ou valor do registo inválido.' }, { status: 400 });
      const zona = zonaDe(d);
      const zid = await zonaCfQueManda(zona);
      if (!zid) {
        const zs = zonaServidor(conta, d, srv) || (d === zona && (await publicadoAqui(zona)) ? zona : '');
        if (zs) return resposta(hestia.addDnsRecord(conta, zs, nome, tipo, valor, ttl, linhaLimpa(c.prio) || undefined), false);
        return NextResponse.json({ erro: 'O DNS deste domínio não está gerido aqui.' }, { status: 400 });
      }
      if (!NA_CLOUDFLARE.includes(tipo)) return NextResponse.json({ erro: 'Por agora só se editam registos A, AAAA, CNAME, TXT e MX.' }, { status: 400 });
      const x = await upsertCloudflareRecord(zid, zona, { type: tipo as CloudflareRecordInput['type'], name: nome, content: valor, ttl, priority: Number(c.prio) || undefined, proxied: c.proxied === true });
      if (x.ok) espelharNoServidor(zona);
      return resposta({ ok: x.ok, error: x.error }, false);
    }
    case 'dns-editar': {
      const id = linhaLimpa(c.id);
      const tipo = linhaLimpa(c.tipo).toUpperCase();
      const nome = linhaLimpa(c.nome) || '@';
      const valor = linhaLimpa(c.valor);
      const ttl = Number(c.ttl) || 3600;
      if (!id || !valor) return NextResponse.json({ erro: 'Registo inválido.' }, { status: 400 });
      const zona = zonaDe(d);
      const zid = await zonaCfQueManda(zona);
      if (!zid) {
        const zs = zonaServidor(conta, d, srv);
        if (zs) return resposta(call('v-change-dns-record', [conta, zs, id, nome, tipo, valor, linhaLimpa(c.prio), 'yes', String(ttl)]), false);
        return NextResponse.json({ erro: 'Zona não encontrada.' }, { status: 400 });
      }
      if (!NA_CLOUDFLARE.includes(tipo)) return NextResponse.json({ erro: 'Este tipo de registo não se edita aqui.' }, { status: 400 });
      // o proxy (nuvem laranja) fica como estava, a não ser que o pedido o mude
      const x = await updateCloudflareDnsRecord(zid, id, zona, { type: tipo as CloudflareRecordInput['type'], name: nome, content: valor, ttl, priority: Number(c.prio) || undefined, proxied: typeof c.proxied === 'boolean' ? c.proxied : undefined });
      if (x.ok) espelharNoServidor(zona);
      return resposta(x, false);
    }
    case 'dns-apagar': {
      const id = linhaLimpa(c.id);
      const zona = zonaDe(d);
      const zid = await zonaCfQueManda(zona);
      const zs = zonaServidor(conta, d, srv);
      if (!zid) return zs ? resposta(hestia.deleteDnsRecord(conta, zs, id), false) : NextResponse.json({ erro: 'Zona não encontrada.' }, { status: 400 });
      const x = await deleteCloudflareDnsRecord(zid, id);
      if (x.ok) espelharNoServidor(zona);
      return resposta(x, false);
    }
    case 'dns-proxy': {
      const id = linhaLimpa(c.id);
      const tipo = linhaLimpa(c.tipo).toUpperCase();
      const nome = linhaLimpa(c.nome) || '@';
      const valor = linhaLimpa(c.valor);
      if (!id || !valor || typeof c.proxied !== 'boolean') return NextResponse.json({ erro: 'Registo inválido.' }, { status: 400 });
      if (!['A', 'AAAA', 'CNAME'].includes(tipo)) return NextResponse.json({ erro: 'Só os registos A, AAAA e CNAME podem ter proxy.' }, { status: 400 });
      const zona = zonaDe(d);
      const zid = await zonaCf(zona);
      if (!zid) return NextResponse.json({ erro: 'O DNS deste domínio não está gerido pelo Vhost.' }, { status: 400 });
      if (!usaNameserversCloudflare(await nameservers(zona))) {
        return NextResponse.json({ erro: 'O domínio não está a usar os nameservers do Vhost.' }, { status: 409 });
      }
      return resposta(updateCloudflareDnsRecord(zid, id, zona, { type: tipo as CloudflareRecordInput['type'], name: nome, content: valor, ttl: c.proxied ? 1 : Number(c.ttl) || 1, proxied: c.proxied }), false);
    }
    case 'dns-reprocessar':
      return reprocessarDns(conta, d, srv, c.ligarEmail === true, r.s.role === 'admin', c.email);
    case 'redir-dominio': {
      const url = linhaLimpa(c.url);
      if (!/^https?:\/\/\S+$/.test(url)) return NextResponse.json({ erro: 'Destino inválido (https://…).' }, { status: 400 });
      return resposta(call('v-add-web-domain-redirect', [conta, d, url, ['301', '302'].includes(String(c.codigo)) ? String(c.codigo) : '301', 'yes']));
    }
    case 'redir-dominio-tirar':
      return resposta(call('v-delete-web-domain-redirect', [conta, d, 'yes']));
    case 'htaccess': {
      // regras do VisualHost no .htaccess: redirecionamentos por caminho e proteção hotlink (sites com Apache)
      if (!w) return NextResponse.json({ erro: 'Este domínio não tem site.' }, { status: 400 });
      const linhas = (Array.isArray(c.linhas) ? c.linhas : []).map(linhaLimpa).filter(Boolean);
      if (linhas.some((l) => !/^(Redirect (301|302) \/\S* https?:\/\/\S+|RewriteEngine On|RewriteCond .+|RewriteRule .+|# .*)$/.test(l))) return NextResponse.json({ erro: 'Regra inválida.' }, { status: 400 });
      await escreverBloco(conta, raiz + '/.htaccess', MARCA_HT, linhas);
      return NextResponse.json({ ok: true });
    }
    case 'php-versao':
      return resposta(hestia.changeWebDomainPhp(conta, d, linhaLimpa(c.versao)));
    case 'php-versao-conta': {
      // a versão do PHP é da conta: todos os sites dela passam para a versão escolhida
      const versao = linhaLimpa(c.versao);
      if (!/^\d\.\d$/.test(versao)) return NextResponse.json({ erro: 'Versão do PHP inválida.' }, { status: 400 });
      const dominios = Object.keys(srv.web[conta] || {});
      const falhas: string[] = [];
      for (const dom of dominios) {
        const x = await hestia.changeWebDomainPhp(conta, dom, versao);
        if (!x.ok) falhas.push(dom);
      }
      // as contas com extensões próprias (vd-php-conta) passam logo os pools novos para o PHP delas
      await executeServerCommand('test -x /usr/local/sbin/vd-php-conta && /usr/local/sbin/vd-php-conta sincronizar || true', { timeoutMs: 60_000 }).catch(() => '');
      return resposta({ ok: !falhas.length, error: falhas.length ? 'Não foi possível mudar: ' + falhas.join(', ') : undefined });
    }
    case 'php-ini': {
      if (!w) return NextResponse.json({ erro: 'Este domínio não tem site.' }, { status: 400 });
      const pares = (Array.isArray(c.regras) ? c.regras : []) as { k: string; v: string }[];
      const linhas = pares.map((p) => `${linhaLimpa(p.k)} = ${linhaLimpa(p.v)}`);
      if (pares.some((p) => !/^[a-z0-9_.]{2,60}$/.test(linhaLimpa(p.k)) || /[;\n]/.test(String(p.v)))) return NextResponse.json({ erro: 'Diretiva PHP inválida.' }, { status: 400 });
      await escreverBloco(conta, raiz + '/.user.ini', MARCA_INI, linhas);
      return NextResponse.json({ ok: true });
    }
    default:
      return NextResponse.json({ erro: 'Ação desconhecida.' }, { status: 400 });
  }
}

/** Qualquer erro que rebente dentro do pedido (o servidor não responde, uma leitura falha, ...) devolve JSON com a causa; antes saía uma página de erro sem
 *  mensagem e o painel só mostrava «A alteração falhou» (Silva, 26/10/2026: o botão Apagar dos domínios). O administrador vê a causa; os outros, uma frase útil. */
/** O Let's Encrypt pode demorar mais do que o site espera por uma resposta (era o erro 502 do «Renovar SSL»): passados 40 s responde que o pedido segue em curso, e o certificado acaba de se emitir por trás. */
async function semDemorarDemais<T extends { ok: boolean; error?: string }>(pedido: Promise<T>, ms = 40_000): Promise<T | { ok: true; aviso: string }> {
  const emCurso = new Promise<{ ok: true; aviso: string }>((resolve) =>
    setTimeout(() => resolve({ ok: true, aviso: 'O pedido do certificado segue em curso no servidor (pode levar uns minutos). Actualize a página daqui a instantes e veja o Histórico de aprovisionamento.' }), ms),
  );
  return Promise.race([pedido, emCurso]);
}

export async function POST(req: NextRequest) {
  try {
    return await tratarPedido(req);
  } catch (e) {
    console.error('[api/vhost/dominio] erro no pedido:', e);
    const r = await sessao().catch(() => null);
    const admin = !!r && 's' in r && r.s.role === 'admin';
    const causa = e instanceof Error ? e.message : String(e);
    return NextResponse.json(
      { erro: mensagemPublica(admin ? 'Erro no pedido: ' + causa : '', admin, 'O servidor não respondeu a tempo. Actualize a lista: se a alteração já estiver feita, não precisa de repetir; se não, tente de novo.') },
      { status: 500 },
    );
  }
}
