'use client';

// Segurança das contas (Silva, 10/12/2026). O servidor verifica todas as contas todos os dias à 01:00, só em leitura
// (/api/cron/seguranca-contas), e esta página mostra o relatório: uma lista de contas com o estado de cada uma e, ao abrir,
// o relatório com as boas práticas, os sites, os formulários e o que fazer. Só o administrador.
import { useEffect, useRef, useState } from 'react';
import { useVH } from '../context';
import type { ScreenFn } from '../screens';
import { esquecerMemoria, useGet, useNaMemoria } from '../carga';
import { route } from '../state';
import { DataTable, Tabs } from './componentes';
import { Carregando } from './avancado';

type Estado = 'ok' | 'dica' | 'atencao' | 'critico';
type Verificacao = { id: string; titulo: string; estado: Estado; detalhe: string; pratica: string };
type Formulario = { tipo: string; onde: string; protecoes: string[]; estado: Estado; nota: string };
type Dominio = { dominio: string; wordpress: { versao: string; admins: string[] } | null; checks: Verificacao[]; formularios: Formulario[] };
type Conta = { conta: string; estado: 'bom' | 'atencao' | 'vulneravel'; criticos: number; atencoes: number; suspensa: boolean; dominios: Dominio[]; checks: Verificacao[] };
type Relatorio = { geradoEm: string; duracaoS: number; servidor: Verificacao[]; contas: Conta[] };
type Dados = { relatorio: Relatorio | null; emCurso: boolean };
type Aba = 'contas' | 'servidor';

const ROTA = '/api/vhost/seguranca-contas';
const ESTADO_CONTA: Record<Conta['estado'], [string, string, number]> = { vulneravel: ['Vulnerável', 'bad', 0], atencao: ['Atenção', 'w', 1], bom: ['Bom', 'ok', 2] };
const ESTADO_CHECK: Record<Estado, [string, string, string]> = {
  critico: ['Grave', 'bad', 'fa-circle-xmark'],
  atencao: ['Atenção', 'w', 'fa-triangle-exclamation'],
  dica: ['Dica', 'off', 'fa-lightbulb'],
  ok: ['Bom', 'ok', 'fa-circle-check'],
};
/** Verificações do servidor com página própria no menu do administrador */
const PAGINA_SERVIDOR: Record<string, [string, string]> = {
  firewall: ['firewall', 'Firewall'],
  fail2ban: ['forca-bruta', 'Força bruta'],
  apt: ['atualizacoes', 'Atualizações'],
  reinicio: ['atualizacoes', 'Atualizações'],
};
const ORDEM: Record<Estado, number> = { critico: 0, atencao: 1, dica: 2, ok: 3 };

/** "2026-12-10 01:00:12" → "10/12/2026 01:00" */
const quando = (s: string | undefined) => {
  const m = s && /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})/.exec(s);
  return m ? `${m[3]}/${m[2]}/${m[1]} ${m[4]}:${m[5]}` : '—';
};

/** Onde se resolve cada problema: a página da conta (menu Gestão) e o nome dela */
const FICHEIROS: [string, string] = ['ficheiros', 'Gestor de ficheiros'];
const WORDPRESS: [string, string] = ['wordpress', 'WordPress'];
const RESOLVER: Record<string, [string, string]> = {
  ssl: ['ssl', 'SSL/TLS'],
  php: ['php', 'Definições PHP'],
  'ficheiros-publicos': FICHEIROS,
  'wp-config': FICHEIROS,
  'wp-copias': FICHEIROS,
  segredos: FICHEIROS,
  formularios: FICHEIROS,
  'wp-versao': WORDPRESS,
  'wp-plugins': WORDPRESS,
  'wp-plugins-inativos': WORDPRESS,
  'wp-temas': WORDPRESS,
  'wp-admins': WORDPRESS,
  'wp-registo': WORDPRESS,
  'wp-xmlrpc': WORDPRESS,
  'wp-debug': WORDPRESS,
  'wp-editor': WORDPRESS,
};

/** Ligação à página onde se resolve o problema; noutra conta (administrador ou revenda), entra primeiro no painel dessa conta */
function Resolver({ id, conta }: { id: string; conta: string }) {
  const vh = useVH();
  const alvo = RESOLVER[id];
  if (!alvo || (conta === vh.me && !vh.hasFeat(undefined, alvo[0]))) return null;
  return (
    <a
      style={{ display: 'inline-block', marginTop: 4, fontSize: 12, fontWeight: 600, color: 'var(--red)', cursor: 'pointer' }}
      onClick={() => {
        vh.closeM();
        if (conta !== vh.me) vh.enterAs(conta);
        vh.nav(route('utilizador', alvo[0]));
      }}
    >
      {vh.t('Abrir')} {vh.t(alvo[1])} <i className="fa-solid fa-arrow-right" />
    </a>
  );
}

function Linha({ k, conta }: { k: Verificacao; conta: string }) {
  const { t } = useVH();
  const [txt, cls, fa] = ESTADO_CHECK[k.estado];
  return (
    <div style={{ display: 'flex', gap: 10, padding: '8px 0', borderTop: '1px solid var(--line, #e5e7eb)' }}>
      <span className={'tag ' + cls} style={{ flex: '0 0 auto', alignSelf: 'flex-start', whiteSpace: 'nowrap' }}>
        <i className={'fa-solid ' + fa} /> {t(txt)}
      </span>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 13, fontWeight: 600 }}>{t(k.titulo)}</div>
        {k.detalhe && <div style={{ fontSize: 12, opacity: 0.75, overflowWrap: 'anywhere' }}>{k.detalhe}</div>}
        {k.estado !== 'ok' && k.pratica && (
          <div style={{ fontSize: 12, marginTop: 2 }}>
            <b>{t('O que fazer:')}</b> {k.pratica}
            <div>
              <Resolver id={k.id} conta={conta} />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

const ord = (l: Verificacao[]) => [...l].sort((a, b) => ORDEM[a.estado] - ORDEM[b.estado]);

/** O relatório de um site: as verificações e os formulários desse site, e mais nada */
function ConteudoSite({ d, conta }: { d: Dominio; conta: string }) {
  const { t } = useVH();
  return (
    <div style={{ marginTop: 14 }}>
      <div style={{ fontSize: 14, fontWeight: 700 }}>
        {d.dominio}
        {d.wordpress && <span style={{ fontSize: 12, fontWeight: 400, opacity: 0.7 }}> · WordPress {d.wordpress.versao}</span>}
      </div>
      {ord(d.checks).map((k) => (
        <Linha key={k.id} k={k} conta={conta} />
      ))}
      {d.formularios.length > 0 && (
        <div style={{ marginTop: 8 }}>
          <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 2 }}>{t('Formulários e pontos de entrada públicos')}</div>
          {[...d.formularios].sort((a, b) => ORDEM[a.estado] - ORDEM[b.estado]).map((f, i) => (
            <div key={i} style={{ display: 'flex', gap: 10, padding: '6px 0', borderTop: '1px solid var(--line, #e5e7eb)' }}>
              <span className={'tag ' + ESTADO_CHECK[f.estado][1]} style={{ flex: '0 0 auto', alignSelf: 'flex-start', whiteSpace: 'nowrap' }}>
                {t(ESTADO_CHECK[f.estado][0])}
              </span>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 12, overflowWrap: 'anywhere' }}>
                  <b>{f.tipo}</b> · {f.onde}
                </div>
                <div style={{ fontSize: 12, opacity: 0.75 }}>
                  {t('Protecções:')} {f.protecoes.length ? f.protecoes.join(', ') : t('nenhuma')}
                  {f.nota && <> — {f.nota}</>}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** O relatório de uma conta inteira (lista do administrador): as verificações da conta e todos os seus sites */
function ConteudoConta({ c }: { c: Conta }) {
  return (
    <div style={{ maxHeight: '65vh', overflow: 'auto', paddingRight: 4 }}>
      {c.checks.length > 0 && ord(c.checks).map((k) => <Linha key={k.id} k={k} conta={c.conta} />)}
      {c.dominios.map((d) => (
        <ConteudoSite key={d.dominio} d={d} conta={c.conta} />
      ))}
    </div>
  );
}

function RelatorioConta({ c }: { c: Conta }) {
  const { t, closeM } = useVH();
  const [est, cls] = ESTADO_CONTA[c.estado];
  return (
    <>
      <h3>
        {t('Relatório da conta')} {c.conta} <span className={'tag ' + cls}>{t(est)}</span>
      </h3>
      <ConteudoConta c={c} />
      <div className="mfoot">
        <button className="btn g" onClick={closeM}>
          {t('Fechar')}
        </button>
      </div>
    </>
  );
}

function Seguranca({ url = ROTA, revenda = false }: { url?: string; revenda?: boolean }) {
  const vh = useVH();
  const { t } = vh;
  const [aba, setAba] = useState<Aba>('contas');
  const { dados, erro, ler } = useGet<Dados>(url);
  // enquanto a verificação corre, vai lendo de 5 em 5 segundos até acabar
  const temporizador = useRef<ReturnType<typeof setInterval> | null>(null);
  const emCurso = !!dados?.emCurso;
  useEffect(() => {
    if (!emCurso) return;
    temporizador.current = setInterval(() => void ler(true), 5000);
    return () => {
      if (temporizador.current) clearInterval(temporizador.current);
    };
  }, [emCurso, ler]);
  useEffect(() => {
    const iniciar = () => {
      esquecerMemoria(url);
      void ler(true);
    };
    window.addEventListener(EVT_VERIFICAR, iniciar);
    return () => window.removeEventListener(EVT_VERIFICAR, iniciar);
  }, [ler, url]);
  if (!dados) return <Carregando erro={erro} ler={ler} />;
  const semRelatorio = !dados.relatorio;
  const r: Relatorio = dados.relatorio || { geradoEm: '', duracaoS: 0, servidor: [], contas: [] };
  const vazio = semRelatorio ? (emCurso ? 'A primeira verificação está a correr. Demora cerca de um minuto.' : 'Ainda não há nenhuma verificação. Carregue em «Verificar agora» ou espere pela da 01:00.') : undefined;
  const contas = [...r.contas].sort((a, b) => ESTADO_CONTA[a.estado][2] - ESTADO_CONTA[b.estado][2] || b.criticos - a.criticos || a.conta.localeCompare(b.conta));
  return (
    <>
      <Tabs<Aba>
        on={aba}
        onChange={setAba}
        tabs={[
          ['contas', revenda ? 'Sites' : 'Contas', revenda ? 'fa-globe' : 'fa-user-shield'],
          ['servidor', 'Servidor', 'fa-server'],
        ]}
      />
      {aba === 'contas' && revenda && <TabelaSites contas={contas} vazio={vazio} />}
      {aba === 'contas' && !revenda && (
        <DataTable
          id="sg-contas"
          umaLinha
          barraFora
          empilhar="tablet"
          rows={contas}
          rowKey={(c) => c.conta}
          search={(c) => c.conta + ' ' + c.dominios.map((d) => d.dominio).join(' ') + ' ' + ESTADO_CONTA[c.estado][0]}
          empty={vazio || 'Não há contas'}
          aoAbrirLinha={(c) => vh.openM(<RelatorioConta c={c} />)}
          cols={[
            { k: 'c', t: 'Conta', sort: (c) => c.conta, cell: (c) => <b>{c.conta}</b> },
            { k: 'e', t: 'Estado', sort: (c) => ESTADO_CONTA[c.estado][2], cell: (c) => <span className={'tag ' + ESTADO_CONTA[c.estado][1]}>{t(ESTADO_CONTA[c.estado][0])}</span> },
            { k: 'g', t: 'Graves', right: true, sort: (c) => c.criticos, cell: (c) => c.criticos },
            { k: 'a', t: 'Atenção', right: true, sort: (c) => c.atencoes, cell: (c) => c.atencoes },
            { k: 's', t: 'Sites', ate: 1300, sort: (c) => c.dominios.length, cell: (c) => c.dominios.map((d) => d.dominio).join(', ') },
          ]}
          actions={(c) => (
            <button className="btn sm g fb-btn" title={t('Ver relatório')} onClick={() => vh.openM(<RelatorioConta c={c} />)}>
              <i className="fa-solid fa-clipboard-list" />
              <span>{t('Relatório')}</span>
            </button>
          )}
          acoesNaColuna
        />
      )}
      {aba === 'servidor' && (
        <DataTable
          id="sg-servidor"
          umaLinha
          barraFora
          empilhar="tablet"
          rows={r.servidor}
          rowKey={(k) => k.id}
          empty={vazio || 'Sem verificações do servidor'}
          {...(!revenda && {
            actions: (k: Verificacao) => {
              const alvo = k.estado !== 'ok' && PAGINA_SERVIDOR[k.id];
              return alvo ? (
                <button className="btn sm g fb-btn" title={t('Abrir') + ' ' + t(alvo[1])} onClick={() => vh.nav(route('admin', alvo[0]))}>
                  <i className="fa-solid fa-arrow-right" />
                  <span>{t(alvo[1])}</span>
                </button>
              ) : null;
            },
            acoesNaColuna: true,
          })}
          cols={[
            { k: 't', t: 'Verificação', sort: (k) => k.titulo, cell: (k) => <b>{t(k.titulo)}</b> },
            { k: 'e', t: 'Estado', sort: (k) => ORDEM[k.estado], cell: (k) => <span className={'tag ' + ESTADO_CHECK[k.estado][1]}>{t(ESTADO_CHECK[k.estado][0])}</span> },
            { k: 'd', t: 'Detalhe', cell: (k) => k.detalhe + (k.estado !== 'ok' && k.pratica ? ' — ' + k.pratica : '') },
          ]}
        />
      )}
    </>
  );
}

const EVT_VERIFICAR = 'vh-sg-verificar';

function BotaoVerificar({ url = ROTA }: { url?: string }) {
  const vh = useVH();
  const d = useNaMemoria<Dados>(url);
  const emCurso = !!d?.emCurso;
  return (
    <button
      className="btn r"
      disabled={emCurso}
      onClick={async () => {
        vh.toast('A começar a verificação…');
        const r = await fetch(url, { method: 'POST' }).catch(() => null);
        if (!r || !r.ok) {
          const j = r ? ((await r.json().catch(() => ({}))) as { erro?: string }) : {};
          vh.toast(j.erro || 'Sem ligação ao site.');
          return;
        }
        window.dispatchEvent(new Event(EVT_VERIFICAR));
        setTimeout(() => window.dispatchEvent(new Event(EVT_VERIFICAR)), 1500);
      }}
    >
      <i className={'fa-solid ' + (emCurso ? 'fa-spinner fa-spin' : 'fa-shield-halved')} />
      {vh.t(emCurso ? 'A verificar…' : 'Verificar agora')}
    </button>
  );
}

function Resumo({ url = ROTA, revenda = false }: { url?: string; revenda?: boolean }) {
  const { t } = useVH();
  const d = useNaMemoria<Dados>(url);
  const r = d?.relatorio;
  return (
    <>
      {t('Estado de cada conta, formulários e boas práticas')}
      {r && (
        <>
          <span className="pdesc-sep">|</span>
          {revenda ? sitesDe(r.contas).filter((x) => x.estado === 'vulneravel').length : r.contas.filter((c) => c.estado === 'vulneravel').length} {t('vulneráveis')}
          <span className="pdesc-sep">|</span>
          {t('Última verificação:')} {quando(r.geradoEm)}
        </>
      )}
    </>
  );
}

export const segurancaContasPagina: ScreenFn = () => ({ title: 'Segurança das contas', desc: 'Estado de cada conta, formulários e boas práticas', descEl: <Resumo />, actions: <BotaoVerificar />, body: <Seguranca /> });


// ======================= Lista dos sites (revenda e «Estado da conta») =======================
// Cada pessoa vê só os sites da sua conta (e, na revenda, dos seus clientes): uma linha por site, com o seu estado; ao abrir, o
// relatório desse site e de mais nenhum (Silva, 11/12/2026).
type Site = { conta: string; d: Dominio; estado: Conta['estado']; graves: number; atencoes: number };

function sitesDe(contas: Conta[]): Site[] {
  return contas
    .flatMap((c) =>
      c.dominios.map((d) => {
        const todos = [...d.checks, ...d.formularios];
        const graves = todos.filter((k) => k.estado === 'critico').length;
        const atencoes = todos.filter((k) => k.estado === 'atencao').length;
        return { conta: c.conta, d, graves, atencoes, estado: (graves ? 'vulneravel' : atencoes ? 'atencao' : 'bom') as Conta['estado'] };
      }),
    )
    .sort((a, b) => ESTADO_CONTA[a.estado][2] - ESTADO_CONTA[b.estado][2] || b.graves - a.graves || a.d.dominio.localeCompare(b.d.dominio));
}

function RelatorioSite({ x }: { x: Site }) {
  const { t, closeM } = useVH();
  const [est, cls] = ESTADO_CONTA[x.estado];
  return (
    <>
      <h3>
        {t('Relatório do site')} <span className={'tag ' + cls}>{t(est)}</span>
      </h3>
      <div style={{ maxHeight: '65vh', overflow: 'auto', paddingRight: 4 }}>
        <ConteudoSite d={x.d} conta={x.conta} />
      </div>
      <div className="mfoot">
        <button className="btn g" onClick={closeM}>
          {t('Fechar')}
        </button>
      </div>
    </>
  );
}

function TabelaSites({ contas, vazio }: { contas: Conta[]; vazio?: string }) {
  const vh = useVH();
  const { t } = vh;
  const sites = sitesDe(contas);
  const variasContas = contas.length > 1;
  return (
    <DataTable
      id="sg-sites"
      umaLinha
      barraFora
      empilhar="tablet"
      rows={sites}
      rowKey={(x) => x.conta + '/' + x.d.dominio}
      search={(x) => x.d.dominio + ' ' + x.conta + ' ' + ESTADO_CONTA[x.estado][0]}
      empty={vazio || 'Não há sites'}
      aoAbrirLinha={(x) => vh.openM(<RelatorioSite x={x} />)}
      cols={[
        { k: 's', t: 'Site', sort: (x) => x.d.dominio, cell: (x) => <b>{x.d.dominio}</b> },
        ...(variasContas ? [{ k: 'c', t: 'Conta', sort: (x: Site) => x.conta, cell: (x: Site) => x.conta }] : []),
        { k: 'e', t: 'Estado', sort: (x) => ESTADO_CONTA[x.estado][2], cell: (x) => <span className={'tag ' + ESTADO_CONTA[x.estado][1]}>{t(ESTADO_CONTA[x.estado][0])}</span> },
        { k: 'g', t: 'Graves', right: true, sort: (x) => x.graves, cell: (x) => x.graves },
        { k: 'a', t: 'Atenção', right: true, sort: (x) => x.atencoes, cell: (x) => x.atencoes },
      ]}
      actions={(x) => (
        <button className="btn sm g fb-btn" title={t('Ver relatório')} onClick={() => vh.openM(<RelatorioSite x={x} />)}>
          <i className="fa-solid fa-clipboard-list" />
          <span>{t('Relatório')}</span>
        </button>
      )}
      acoesNaColuna
    />
  );
}

function ListaSites({ contas, vazio }: { contas: Conta[]; vazio?: string }) {
  return (
    <>
      <Tabs<'sites'> on="sites" onChange={() => {}} tabs={[['sites', 'Sites', 'fa-globe']]} />
      <TabelaSites contas={contas} vazio={vazio} />
    </>
  );
}

/** Menu da revenda: «Segurança das contas» — a mesma página do administrador (separadores Contas e Servidor, «Verificar agora»), com os sites da conta e dos clientes dela */
const rotaRevenda = (me: string) => ROTA + '?conta=' + encodeURIComponent(me);
export const segurancaSitesPagina: ScreenFn = (vh) => ({
  title: 'Segurança das contas',
  desc: 'Estado de cada conta, formulários e boas práticas',
  descEl: <Resumo url={rotaRevenda(vh.me)} revenda />,
  actions: <BotaoVerificar url={rotaRevenda(vh.me)} />,
  body: <Seguranca url={rotaRevenda(vh.me)} revenda />,
});

// ======================= Estado da conta (menu do utilizador) =======================
type EstadoConta = { conta: Conta | null; geradoEm: string | null };

function EstadoDaConta() {
  const { t, me } = useVH();
  const { dados, erro, ler } = useGet<EstadoConta>(ROTA_CONTA + '?conta=' + encodeURIComponent(me));
  if (!dados) return <Carregando erro={erro} ler={ler} />;
  const c = dados.conta;
  if (!c) return <ListaSites contas={[]} vazio="Esta conta ainda não foi verificada. A verificação corre todos os dias à 01:00." />;
  const [est, cls] = ESTADO_CONTA[c.estado];
  return (
    <>
      <p style={{ fontSize: 13, margin: '4px 0 12px' }}>
        <span className={'tag ' + cls}>{t(est)}</span> {c.criticos} {t('graves')} · {c.atencoes} {t('em atenção')} · {c.dominios.length} {t(c.dominios.length === 1 ? 'site' : 'sites')} · {t('Última verificação:')} {quando(dados.geradoEm || undefined)}
      </p>
      <ListaSites contas={[c]} />
    </>
  );
}

const ROTA_CONTA = '/api/vhost/estado-conta';
export const estadoContaPagina: ScreenFn = () => ({ title: 'Estado da conta', desc: 'Segurança dos sites da conta, formulários e boas práticas', body: <EstadoDaConta /> });
