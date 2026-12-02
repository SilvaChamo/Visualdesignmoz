'use client';

// Peças repetidas dos ecrãs. Geram o mesmo HTML (e as mesmas classes) que a maquete,
// para que o CSS de generated/maquete.css se aplique tal e qual.
import { Fragment, useContext, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ServerStatusModal, useSystemStatus } from '@/components/vhost/comuns/ServerStatusWidget';
import { ConsultaPagina, TopoCartao, useVH } from './context';
import { corUso } from './cor-uso';
import { ChangeRoleModal } from './modals';
import { noServidor } from './paginas/acoes';
import { EscolherColunas, useColunas } from './paginas/componentes';
import { EN, HX, MENU, ROLES } from './generated/data';
import { MENU_SO_DOMINIO, itemSoDominio, descFor, findItem, gItem, ico, initials, nomeNivel, route, rotuloItem, soDominioDe } from './state';
import type { Account, HxState, MenuItem, Role } from './types';
import type { Screen } from './screens';
import { GLOBAL } from './generated/data';

export const RC: Record<Role, string> = { admin: 'c8', revenda: 'c2', profissional: 'c3', cliente: 'c5' };
export const RI: Record<Role, string> = { admin: 'fa-user-gear', revenda: 'fa-user-tie', profissional: 'fa-briefcase', cliente: 'fa-user' };

// Avatar: foto ligada ao e-mail (Gravatar, por SHA-256); sem foto, fundo preto com as iniciais do nome da conta
const GRAV: Record<string, string> = {};
async function gravatarHash(email: string) {
  if (!GRAV[email]) {
    const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(email));
    GRAV[email] = [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  return GRAV[email];
}

/** Foto do Gravatar do primeiro e-mail que a tiver (o da conta e depois os `outros`); só sem nenhuma ficam as iniciais */
export function Avatar({ a, outros = [] }: { a: Account; outros?: (string | undefined)[] }) {
  const lista = [...new Set([a.email, ...outros].map((e) => (e || '').trim().toLowerCase()).filter(Boolean))];
  const chave = lista.join(',');
  const [tentativa, setTentativa] = useState({ chave, i: 0 });
  const i = tentativa.chave === chave ? tentativa.i : 0;
  const email = lista[i] || '';
  const [src, setSrc] = useState<string | null>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    let off = false;
    setSrc(null);
    setShown(false);
    if (!email || !globalThis.crypto?.subtle) return;
    gravatarHash(email)
      .then((h) => !off && setSrc('https://www.gravatar.com/avatar/' + h + '?s=80&d=404'))
      .catch(() => {});
    return () => {
      off = true;
    };
  }, [email]);
  return (
    <div className="av" title={a.email || a.name}>
      <span>{initials(a.name)}</span>
      {src && <img alt="" hidden={!shown} src={src} onLoad={() => setShown(true)} onError={() => (setSrc(null), setTentativa({ chave, i: i + 1 }))} />}
    </div>
  );
}

/** Botãozinho que lê o estado do servidor (CPU, memória) na hora: o painel já não lê sozinho de tempos a tempos (Silva, 22/10/2026) */
export function AtualizarEstado({ linha = false }: { linha?: boolean }) {
  const { t } = useVH();
  const { fetchStatus, lendo } = useSystemStatus();
  return (
    <button type="button" className={'stat-refresh' + (linha ? ' stat-refresh-linha' : '')} title={t('Atualizar o CPU agora')} aria-label={t('Atualizar o CPU agora')} disabled={lendo} onClick={() => void fetchStatus()}>
      <i className={'fa-solid fa-rotate' + (lendo ? ' fa-spin' : '')} />
    </button>
  );
}

/** `uso`: só a barra muda de cor com o enchimento (verde, âmbar, vermelho) — o número mantém sempre a sua cor; `cor` força a cor da barra (ex.: caixas quase cheias) */
export function Stat({ title, v, m, p, uso = false, cor, acao }: { title: ReactNode; v: ReactNode; m: string; p: number; uso?: boolean; cor?: string; acao?: ReactNode }) {
  const { t } = useVH();
  const c = cor ?? (uso ? corUso(p) : undefined);
  return (
    <div className="card stat">
      {acao && <div className="stat-acao">{acao}</div>}
      <small>{typeof title === 'string' ? t(title) : title}</small>
      <strong>
        {v} <span>{t(m)}</span>
      </strong>
      <div className="bar">
        <span style={{ width: Math.min(p, 100) + '%', ...(c ? { background: c } : {}) }} />
      </div>
    </div>
  );
}

/** Título de um cartão da barra lateral direita: sempre numa só linha, em qualquer ecrã e língua (Silva, 27/10/2026: «não quero duas linhas
 *  de título nesta barra, independentemente do dispositivo»). Só encolhe a letra, em passos de 0,5 px (até 10 px), se não couber na largura
 *  do cartão; se couber, fica com o tamanho de sempre. */
function TituloUmaLinha({ texto }: { texto: string }) {
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ajustar = () => {
      el.style.fontSize = '';
      let px = parseFloat(getComputedStyle(el).fontSize);
      while (el.scrollWidth > el.clientWidth + 0.5 && px > 10) {
        px -= 0.5;
        el.style.fontSize = px + 'px';
      }
    };
    ajustar();
    const obs = new ResizeObserver(ajustar);
    obs.observe(el);
    // o tipo de letra pode chegar depois da primeira medição
    document.fonts?.ready.then(ajustar).catch(() => {});
    return () => obs.disconnect();
  }, [texto]);
  return (
    <b ref={ref} title={texto}>
      {texto}
    </b>
  );
}

export function Tool({ fa, c, title, sub, onClick }: { fa: string; c: string; title: string; sub: string; onClick: () => void }) {
  const { t } = useVH();
  return (
    <div className="card tool" onClick={onClick}>
      <div className={'ic ' + c} style={{ width: 30, height: 30, fontSize: 22 }}>
        <i className={ico(fa)} />
      </div>
      <div>
        <TituloUmaLinha texto={t(title)} />
        <span>{t(sub)}</span>
      </div>
    </div>
  );
}

export function MyAccountTool() {
  const { a, setLevel } = useVH();
  return (
    <Tool
      fa="fa-house-user"
      c="c3"
      title="A minha conta"
      sub={`${a.domains.length} domínios · ${a.mails.length} e-mails · nível Utilizador`}
      onClick={() => setLevel('utilizador')}
    />
  );
}

export function HxTag({ s }: { s: HxState }) {
  return <span className={'tag hx-' + s}>{HX[s]}</span>;
}

export function HxCard({ hx }: { hx: MenuItem['hx'] }) {
  return (
    <div className="card">
      <small>No servidor</small>
      <HxTag s={hx.s} />
      {hx.n && <p style={{ marginTop: 8, lineHeight: 1.5 }}>{hx.n}</p>}
      {hx.cmd && (
        <p style={{ marginTop: 8, color: 'var(--muted)', fontSize: 12.5 }}>
          Comandos: <code>{hx.cmd}</code>
        </p>
      )}
    </div>
  );
}

/** Faixa por baixo da barra de cima: Widgets/Menu no painel inicial, caminho nas outras páginas, e o domínio. */
/** Seletor de domínio (lado direito da faixa de navegação): botão com o domínio e lista com filtro, como no DA */
/** Nome de domínio com sítios para passar à linha de baixo só depois dos pontos dos subdomínios: o domínio principal
 *  fica sempre inteiro (visualdesignmoz.com, entrecamposblog.co.mz — com .co.mz, .org.mz… são três partes) */
export function dominioComQuebras(nome: string) {
  const partes = nome.split('.');
  const n = partes.length;
  const sld = n >= 3 && partes[n - 1].length === 2 && /^(co|com|org|net|gov|edu|ac|nom|adv)$/.test(partes[n - 2]);
  const principal = sld ? 3 : 2;
  return partes.map((p, i) => (
    <Fragment key={i}>
      {i > 0 && '.'}
      {i > 0 && n - i >= principal && <wbr />}
      {p}
    </Fragment>
  ));
}

function DomSelector({ soSites, url }: { soSites?: boolean; url?: Screen['dominioUrl'] }) {
  const { s, a, t, setDominio, nav } = useVH();
  // só os domínios com que a página trabalha: o seletor mostra sempre o mesmo domínio que a página
  const daPagina = a.domains.filter((d) => !soSites || (!d.soEmail && !d.soDominio)).map((d) => d.name); // o principal vem à cabeça (vhost-dados.ts)
  const doms = [...daPagina].sort((x, y) => x.localeCompare(y));
  // domínio do endereço; senão o escolhido; sem escolha (ou fora desta página): o principal da conta
  const atual = url?.d || (s.dominio && daPagina.includes(s.dominio) ? s.dominio : daPagina[0] || '');
  const [aberto, setAberto] = useState(false);
  const [q, setQ] = useState('');
  const [i, setI] = useState(0);
  const caixa = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => !caixa.current?.contains(e.target as Node) && setAberto(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setAberto(false);
    document.addEventListener('mousedown', fora);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', fora);
      document.removeEventListener('keydown', esc);
    };
  }, [aberto]);
  if (!doms.length) return null;
  const lista = doms.filter((d) => d.includes(q.trim().toLowerCase()));
  const escolher = (d?: string) => {
    if (!d) return;
    setAberto(false);
    if (d === atual) return;
    if (url) {
      setDominio(d, false);
      nav(url.ir(d));
    } else setDominio(d);
  };
  const teclas = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') (e.preventDefault(), setI((x) => Math.min(x + 1, lista.length - 1)));
    else if (e.key === 'ArrowUp') (e.preventDefault(), setI((x) => Math.max(x - 1, 0)));
    else if (e.key === 'Enter') (e.preventDefault(), escolher(lista[i]));
  };
  return (
    <div className="da-domain-selector dom-sel" ref={caixa}>
      <button
        className={'dom-btn' + (aberto ? ' on' : '')}
        onClick={() => {
          setAberto(!aberto);
          setQ('');
          setI(Math.max(0, doms.indexOf(atual)));
        }}
        aria-haspopup="listbox"
        aria-expanded={aberto}
        title={t('Escolher domínio')}
      >
        <i className="fa-solid fa-globe" />
        {/* um domínio comprido: a letra diminui até caber numa linha (titulo-ajustado.ts); só no limite passa à linha de
            baixo, encostado à direita e partido em qualquer letra (Silva, 14/10/2026) — nunca "…" */}
        <span>{atual}</span>
        <span className="chevs" aria-hidden>
          <i className="fa-solid fa-chevron-up" />
          <i className="fa-solid fa-chevron-down" />
        </span>
      </button>
      {aberto && (
        <div className="dom-menu">
          <div className="dom-filtro">
            <i className="fa-solid fa-filter" />
            <input
              autoFocus
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setI(0);
              }}
              onKeyDown={teclas}
              placeholder={t('Filtrar domínios')}
              aria-label={t('Filtrar domínios')}
            />
            <button onClick={() => (q ? setQ('') : setAberto(false))} title={t(q ? 'Limpar' : 'Fechar')}>
              <i className="fa-solid fa-xmark" />
            </button>
          </div>
          <div className="dom-lista" role="listbox">
            {lista.map((d, k) => (
              <button key={d} role="option" aria-selected={d === atual} className={(d === atual ? 'on' : '') + (k === i ? ' foco' : '')} onMouseEnter={() => setI(k)} onClick={() => escolher(d)}>
                {d === atual && <i className="fa-solid fa-check" />}
                <span>{d}</span>
              </button>
            ))}
            {!lista.length && <div className="dom-vazio">{t('Nenhum domínio com esse nome')}</div>}
          </div>
        </div>
      )}
    </div>
  );
}

/** Os separadores da página aberta (o principal e, se houver, o de dentro dele) — lidos do que está à vista, para entrarem no caminho
 *  (Silva, 21/10/2026: "cada tab seja adicionado no caminho"). Cada página escolhe o separador sozinha; assim o caminho acompanha-o
 *  sem cada página ter de o dizer. */
function useSeparadoresAbertos(): string[] {
  const [abas, setAbas] = useState<string[]>([]);
  useEffect(() => {
    let pedido = 0;
    const ler = () => {
      pedido = 0;
      const visiveis = Array.from(document.querySelectorAll<HTMLElement>('.vh .da-main-card .ptabs')).filter((el) => !el.closest('.pg-slot[aria-hidden="true"]'));
      const principal = visiveis.find((el) => !el.classList.contains('sub'));
      const interno = visiveis.find((el) => el.classList.contains('sub'));
      const nome = (el?: HTMLElement) => el?.querySelector<HTMLElement>('button[aria-selected="true"]')?.textContent?.trim() || '';
      const novo = [nome(principal), nome(interno)].filter(Boolean);
      setAbas((atual) => (atual.length === novo.length && atual.every((x, i) => x === novo[i]) ? atual : novo));
    };
    const agendar = () => {
      if (!pedido) pedido = requestAnimationFrame(ler);
    };
    agendar();
    const obs = new MutationObserver(agendar);
    obs.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-selected', 'aria-hidden'] });
    return () => {
      obs.disconnect();
      cancelAnimationFrame(pedido);
    };
  }, []);
  return abas;
}

export function SwitcherBar({ title, crumbs, dominios, dominioUrl }: { title: string; crumbs?: { t: string; path?: string }[]; dominios?: Screen['dominios']; dominioUrl?: Screen['dominioUrl'] }) {
  const { s, a, t, go, nav, toast, setDashTab } = useVH();
  const base = crumbs && crumbs.length ? crumbs : [{ t: title || s.page }];
  // cada separador aberto entra no caminho (a menos que já lá esteja, como o 1.º separador que tem o nome da página)
  const trail: { t: string; path?: string }[] = [...base];
  for (const aba of useSeparadoresAbertos()) if (!trail.some((c) => t(c.t) === aba)) trail.push({ t: aba });
  const doms = a && a.domains && a.domains.length ? a.domains : [{ name: '—' }];
  const isHome = s.page === 'inicio' || !s.page;
  return (
    <div className="da-switcher-bar">
      {isHome ? (
        <div className="da-switcher-tabs">
          <button className={'da-sw-tab' + (s.dashTab === 'widgets' ? ' on' : '')} onClick={() => setDashTab('widgets')} title="Widgets">
            <i className="fa-solid fa-bars-staggered" /> Widgets
          </button>
          <button className={'da-sw-tab' + (s.dashTab === 'menu' ? ' on' : '')} onClick={() => setDashTab('menu')} title={t('Menu')}>
            <i className="fa-solid fa-border-all" /> {t('Menu')}
          </button>
        </div>
      ) : (
        <div className="da-breadcrumb" style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 700, color: 'var(--muted)' }}>
          {/* no telemóvel só a casa (volta ao Início): o nome da página já está na barra de cima e o domínio fica com o
              resto da faixa (Silva, 14/10/2026) */}
          <a className="da-bc-casa" onClick={() => go('inicio')} title={t('Início')} aria-label={t('Início')}>
            <i className="fa-solid fa-house" />
            {/* o texto «Início» ao lado da casa (Silva, 18/11/2026) */}
            <span className="da-bc-casa-txt">{t('Início')}</span>
          </a>
          <i className="fa-solid fa-folder-tree" style={{ color: 'var(--red)', fontSize: 13, marginRight: 2 }} />
          <a onClick={() => go('inicio')} style={{ cursor: 'pointer', color: 'var(--muted)', textDecoration: 'none' }}>
            {t(s.level ? nomeNivel(s.level) : 'Início')}
          </a>
          {trail.map((c, i) => (
            <Fragment key={i}>
              <i className="fa-solid fa-chevron-right" style={{ fontSize: 10, color: 'var(--muted)' }} />
              {c.path && i < trail.length - 1 ? (
                <a onClick={() => nav(c.path!)} style={{ cursor: 'pointer', color: 'var(--muted)', textDecoration: 'none' }}>
                  {t(c.t)}
                </a>
              ) : (
                <span style={{ color: i === trail.length - 1 ? 'var(--red)' : 'var(--ink)', fontWeight: i === trail.length - 1 ? 800 : 700 }}>
                  {t(c.t)}
                </span>
              )}
            </Fragment>
          ))}
        </div>
      )}
      <DomSelector soSites={dominios === 'sites'} url={dominioUrl} />
    </div>
  );
}

/** "Entrar como": já não há faixa amarela — o botão de voltar está na barra de cima (VisualHostApp, `btn-imp`) */
export function ImpBanner() {
  return null;
}

/** Notas técnicas no fim da página (endereço, equivalente DirectAdmin e situação no Hestia) */
export function RouteFoot() {
  const { s } = useVH();
  const g = GLOBAL[s.page];
  if (!s.notes || (g && g.demo)) return null;
  const it = g ? gItem(s) : findItem(s.level, s.page);
  if (!it) return null;
  return (
    <div className="rfoot">
      <span>
        Endereço no painel <code>{route(s.level, s.page) + (g && g.sub ? '/' + s.gsub : '')}</code>
      </span>
      <span>
        Equivalente no painel anterior <code>{it.da}</code>
      </span>
      <span>
        No servidor <HxTag s={it.hx.s} />
      </span>
    </div>
  );
}

EN['Não foi possível abrir o painel de manutenção (sem permissão de administrador do site ou sem ligação).'] ??=
  'Could not open the maintenance panel (no site administrator permission, or no connection).';

/** Popup da chave: o mesmo "Painel de Manutenção do Servidor Multi-Site" da dashboard do site, o próprio componente (Silva,
 *  21/10/2026: "copiar tal e qual 100%"). Fora do painel (portal no body), com o desenho original mas o fundo e os cantos dos popups do painel (paginas.css, .vh-popup-manut); lê e actua pela mesma
 *  rota (/api/admin/system-status) e só começa a ler quando abre. */
function PopupManutencao({ fechar }: { fechar: () => void }) {
  const { toast, t } = useVH();
  const { data, loading, fetchStatus } = useSystemStatus(true); // aberta: números de 8 em 8 s
  // a rota só responde a administradores do site: sem resposta, avisa em vez de ficar sem abrir
  useEffect(() => {
    if (!loading && !data) {
      toast(t('Não foi possível abrir o painel de manutenção (sem permissão de administrador do site ou sem ligação).'));
      fechar();
    }
  }, [loading, data, toast, t, fechar]);
  if (!data || typeof document === 'undefined') return null;
  return createPortal(
    <div className="vh-popup-manut">
      <ServerStatusModal isOpen onClose={fechar} data={data} onRefresh={fetchStatus} />
    </div>,
    document.body,
  );
}

/** Estado do servidor (dados reais: Hestia + recursos do sistema), no painel inicial do administrador */
export function ServerInfoCard() {
  const { s, me } = useVH();
  const [popup, setPopup] = useState(false);
  const { data: vivo } = useSystemStatus(false, true); // o cartão actualiza-se sozinho de minuto a minuto (Silva, 31/10/2026)
  const v = s.srv;
  if (!v) return null;
  const label = { fontSize: 11, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.4px' } as const;
  const metric = { display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, color: 'var(--muted)', fontSize: 10.5 } as const;
  const parados = v.servicos.filter((x) => !x.ativo);
  const bd = v.servicos.find((x) => /mariadb|mysql/i.test(x.nome));
  // o mesmo CPU da janela de manutenção: a leitura ao vivo, partilhada; sem ela, a medida do painel (média entre leituras) ou a carga
  const cpu = vivo?.cpu.usage ?? (v.cpuPct != null && v.cpuPct >= 0 ? v.cpuPct : Math.min(100, Math.round((v.carga[0] / Math.max(1, v.cpus)) * 1000) / 10));
  const gbT = (n: number) => String(n).replace('.', ',') + ' GB';
  const discoPct = v.discoTotalGb ? Math.min(100, Math.round((v.discoUsadoGb / v.discoTotalGb) * 1000) / 10) : 0;
  // o disco foi aumentado mas a partição do sistema ainda não foi alargada (o espaço novo ainda não se pode usar)
  const porAlargar = !!v.discoFisicoGb && v.discoFisicoGb > v.discoTotalGb * 1.05;
  const cor = (p: number) => (p >= 85 ? 'var(--red)' : p >= 65 ? '#f59e0b' : '#10b981');
  const maior = Object.entries(s.acc).sort((x, y) => (y[1].discoMb || 0) - (x[1].discoMb || 0))[0];
  const pct = (n: number) => String(n).replace('.', ',') + '%';
  return (
    <div className="card server-card" style={{ marginBottom: 16, padding: 16, borderRadius: 'var(--r)' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, paddingBottom: 10, borderBottom: '1px solid var(--line)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11.5, fontWeight: 700, letterSpacing: '.5px', color: 'var(--muted)' }}>
          <span style={{ color: parados.length ? '#f59e0b' : '#10b981', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <i className="fa-solid fa-circle" style={{ fontSize: 7 }} />
            <span style={{ color: 'var(--muted)' }}>SERVIDOR</span>
          </span>
          <span style={{ width: 1, height: 12, background: 'var(--line)', display: 'inline-block' }} />
          <span style={{ color: parados.length ? '#f59e0b' : '#10b981' }} title={parados.map((x) => x.nome).join(', ')}>
            {parados.length ? parados.length + (parados.length === 1 ? ' serviço parado' : ' serviços parados') : 'activo'}
          </span>
        </div>
        {/* a chave abre o popup do Painel de Manutenção do Servidor, o da dashboard do site (Silva, 21/10/2026) */}
        <button type="button" className="srv-chave" onClick={() => setPopup(true)} title="Painel de manutenção do servidor" aria-label="Painel de manutenção do servidor">
          <i className="fa-solid fa-wrench" />
        </button>
        {popup && <PopupManutencao fechar={() => setPopup(false)} />}
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 10 }}>
        <small style={label}>Utilizador</small>
        <strong style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--ink)' }}>{me}</strong>
      </div>

      {/* o nome da marca no lugar do endereço do servidor (pedido do Silva, 14/10/2026: o endereço longo encostava ao
          título); o endereço, o sistema e há quanto tempo está ligado ficam no texto que aparece ao passar o rato */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 10 }}>
        <small style={label}>Servidor</small>
        <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--ink)', textAlign: 'right' }} title={v.hostname + ' · ' + v.so + ' · Hestia ' + v.hestia + ' · ligado há ' + v.ligadoHa}>
          VisualDesign
        </span>
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 12 }}>
        <small style={label}>IP do Servidor</small>
        <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--ink)' }}>{v.ips[0] || '—'}</span>
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, paddingBottom: 10, borderBottom: '1px solid var(--line)', fontSize: 12 }}>
        <div>
          <b style={{ fontWeight: 800, color: 'var(--ink)' }}>{v.nSites}</b> <span style={{ color: 'var(--muted)', fontWeight: 700, fontSize: 10.5 }}>WEBSITES</span>
        </div>
        <div style={{ textAlign: 'right' }}>
          <b style={{ fontWeight: 800, color: 'var(--ink)' }}>{v.nContas}</b> <span style={{ color: 'var(--muted)', fontWeight: 700, fontSize: 10.5 }}>UTILIZADORES</span>
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 12 }}>
        {bd && (
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11.5 }}>
            <span style={metric}>
              <i className="fa-solid fa-database" style={{ color: bd.ativo ? '#10b981' : 'var(--red)' }} /> BASE DE DADOS ({bd.nome.toUpperCase()})
            </span>
            <span style={{ color: bd.ativo ? '#10b981' : 'var(--red)', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              {bd.ativo ? 'Ativo' : 'Parado'} <i className="fa-solid fa-circle" style={{ fontSize: 7 }} />
            </span>
          </div>
        )}

        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginBottom: 4 }}>
            <span style={metric} title={pct(cpu) + ' de ' + v.cpus + ' núcleos · carga ' + v.carga.join(' / ')}>
              <i className="fa-solid fa-gear" style={{ color: 'var(--red)' }} /> CONSUMO CPU <AtualizarEstado linha />
            </span>
            <b style={{ color: 'var(--ink)', whiteSpace: 'nowrap' }}>{pct(cpu)}</b>
          </div>
          <div className="bar" style={{ height: 6 }}>
            <span style={{ width: cpu + '%', background: cor(cpu) }} />
          </div>
        </div>

        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginBottom: 4 }}>
            <span style={metric} title={'de ' + String(v.memTotalGb).replace('.', ',') + ' GB'}>
              <i className="fa-solid fa-memory" style={{ color: '#0284c7' }} /> USO DE RAM
            </span>
            <b style={{ color: 'var(--ink)' }}>
              {pct(v.memPct)} <span style={{ color: 'var(--muted)', fontWeight: 600 }}>de {gbT(v.memTotalGb)}</span>
            </b>
          </div>
          <div className="bar" style={{ height: 6 }}>
            <span style={{ width: v.memPct + '%', background: v.memPct >= 85 ? 'var(--red)' : '#0284c7' }} />
          </div>
        </div>

        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginBottom: 4 }}>
            <span style={metric}>
              <i className="fa-solid fa-hard-drive" style={{ color: '#7c3aed' }} /> DISCO
            </span>
            <b style={{ color: 'var(--ink)', whiteSpace: 'nowrap' }}>
              {gbT(v.discoUsadoGb)} <span style={{ color: 'var(--muted)', fontWeight: 600 }}>de {gbT(v.discoTotalGb)} · {pct(discoPct)}</span>
            </b>
          </div>
          <div className="bar" style={{ height: 6 }}>
            <span style={{ width: discoPct + '%', background: cor(discoPct) }} />
          </div>
          {porAlargar && (
            <div style={{ marginTop: 6, fontSize: 11, lineHeight: 1.4, color: '#b45309' }}>
              O disco tem {gbT(v.discoFisicoGb!)}, mas a partição do sistema só usa {gbT(v.discoTotalGb)}: falta alargá-la para o espaço novo
              ficar disponível.
            </div>
          )}
        </div>
      </div>

      {maior && (
        <div className="server-card-box">
          <small style={{ display: 'block', fontSize: 10, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.4px', marginBottom: 3 }}>
            CONTA COM MAIS ESPAÇO:
          </small>
          <div style={{ fontWeight: 800, color: 'var(--ink)', marginBottom: 2 }}>{maior[0]}</div>
          <div style={{ fontSize: 11, color: 'var(--muted)' }}>
            Disco: <b style={{ color: 'var(--red)' }}>{maior[1].disk}</b> | Domínios: <b style={{ color: 'var(--ink)' }}>{maior[1].domains.length}</b>
          </div>
        </div>
      )}
    </div>
  );
}

/** Separador "Menu" do painel inicial: todas as páginas do painel em cartões, por categoria */
export function DaHomeCards() {
  const { s, t, go, hasFeat } = useVH();
  const soDominio = soDominioDe(s);
  const categories = MENU[s.level].filter(([g]) => g !== 'Início' && (!soDominio || MENU_SO_DOMINIO.includes(g) || g === 'E-mail'));
  return (
    <div className="da-home-wrapper">
      <div className="da-home-grid">
        {categories.map(([g, items]) => {
          const vis = items.filter((it) => hasFeat(it.feat, it.id) && (!soDominio || itemSoDominio(g, it.id)));
          if (!vis.length) return null;
          return (
            <div className="da-cat-section" style={{ marginBottom: 24 }} key={g}>
              <div className="da-cat-header">
                <span className="da-cat-title">{t(soDominio && g === 'Compras e encomendas' ? 'Compras' : g)}</span>
              </div>
              <div className="da-grid">
                {vis.map((it) => (
                  <div className="da-card" onClick={() => go(it.id)} key={it.id}>
                    <div className={'da-card-ic ' + it.c}>
                      <i className={ico(it.fa)} />
                    </div>
                    <span className="da-card-title">{t(rotuloItem(s, it))}</span>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// Contas (admin: todas / por tipo; revenda: só as que criou)
export function UsersTable({ rows, showCreator = true }: { rows: [string, Account][]; showCreator?: boolean }) {
  // o nome fica sempre; as outras escolhem-se no "Colunas", depois de "Estado" (Silva, 2/12/2026)
  const cols = [
    { k: 'tipo', t: 'Tipo' },
    ...(showCreator ? [{ k: 'criador', t: 'Criado por' }] : []),
    { k: 'pkg', t: 'Pacote' },
    { k: 'ndom', t: 'Domínios' },
    { k: 'disk', t: 'Disco' },
    { k: 'estado', t: 'Estado' },
  ];
  const [vis, alternar] = useColunas('painel-contas', cols);
  const ve = (k: string) => vis.includes(k);
  const vh = useVH();
  const { s, me, t, openM, enterAs } = vh;
  const toggleState = (u: string) => {
    const suspender = s.acc[u].state === 'ok';
    noServidor(vh, { acao: suspender ? 'suspender' : 'reativar', contas: [u] }, () => u + ': ' + (suspender ? 'suspenso' : 'reativado'));
  };
  return (
    <div className="tbl deslize-mobile">
      <table>
        <thead>
          <tr>
            <th>{t('Utilizador')}</th>
            {cols.filter((c) => ve(c.k)).map((c) => (
              <th key={c.k}>{t(c.t)}</th>
            ))}
            {/* à esquerda da célula: fica logo depois da última coluna, à vista mesmo quando os botões das linhas passam da largura */}
            <th className="dt-th-cols" style={{ textAlign: 'left' }}>
              <EscolherColunas cols={cols} vis={vis} onToggle={alternar} cab />
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.length ? (
            rows.map(([u, a]) => {
              const ok = a.state === 'ok';
              return (
                <tr key={u}>
                  <td>
                    <div className="cell">
                      <div className={'ic ' + RC[a.role]}>
                        <i className={'fa-solid ' + RI[a.role]} />
                      </div>
                      <div>
                        <b>{u}</b>
                      </div>
                    </div>
                  </td>
                  {ve('tipo') && (
                    <td data-t={t('Tipo')}>
                      <span className="tag off">{t(ROLES[a.role])}</span>
                    </td>
                  )}
                  {ve('criador') && <td data-t={t('Criado por')}>{a.creator}</td>}
                  {ve('pkg') && <td data-t={t('Pacote')}>{a.pkg}</td>}
                  {ve('ndom') && <td data-t={t('Domínios')}>{a.domains.length}</td>}
                  {ve('disk') && <td data-t={t('Disco')}>{a.disk}</td>}
                  {ve('estado') && <td data-t={t('Estado')}>{ok ? <span className="tag ok">{t('Ativo')}</span> : <span className="tag off">{t('Suspenso')}</span>}</td>}
                  <td className="dt-acoes-linha" style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                    {u === me ? (
                      <span className="tag off">{t('A sua conta')}</span>
                    ) : (
                      <>
                        {s.level === 'admin' && (
                          <>
                            <button className="btn g sm" onClick={() => openM(<ChangeRoleModal u={u} />)} title={t('Mudar tipo de conta')}>
                              <i className="fa-solid fa-user-tag" />
                              <span className="btn-txt-tel">{t('Mudar tipo de conta')}</span>
                            </button>{' '}
                          </>
                        )}
                        <button className="btn g sm" onClick={() => toggleState(u)} title={t(ok ? 'Suspender' : 'Reativar')}>
                          <i className={'fa-solid ' + (ok ? 'fa-pause' : 'fa-play')} />
                          <span className="btn-txt-tel">{t(ok ? 'Suspender' : 'Reativar')}</span>
                        </button>{' '}
                        <button className="btn g sm" title={t('Entrar no painel desta conta')} onClick={() => enterAs(u)}>
                          <i className="fa-solid fa-right-to-bracket" />
                          {t('Entrar')}
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              );
            })
          ) : (
            <tr>
              <td colSpan={vis.length + 2} className="empty">
                Ainda não há contas aqui
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

export function DomTable({ filter = '', recuoInicial = false }: { filter?: string; recuoInicial?: boolean }) {
  const { a, s, t, nav, setDominio } = useVH();
  const rows = a.domains.filter((d) => d.name.includes(filter));
  // o disco de cada linha é só o do site (ficheiros); o total da conta está no cartão "Espaço em disco" — dito às claras
  // para o cliente não comparar os dois (Silva, 16/10/2026: "não é explícito, ele pode reclamar")
  const ajudaDisco = t('Espaço usado pelos ficheiros deste site. O total da conta (com e-mails e bases de dados) está em Espaço em disco, por cima.');
  return (
    <div className={'tbl deslize-mobile dominios-widget-list' + (recuoInicial ? ' com-recuo-inicial' : '')}>
      <table>
        <thead>
          <tr>
            <th>{t('Domínio')}</th>
            <th>SSL</th>
            <th>{t('E-mails')}</th>
            <th>PHP</th>
            <th title={ajudaDisco}>{t('Disco')}</th>
            <th>{t('Estado')}</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {rows.length ? (
            rows.map((d) => (
              <tr key={d.name}>
                <td>
                  <div className="cell">
                    <div className="ic c1">
                      <i className={d.wp ? 'fa-brands fa-wordpress' : 'fa-solid fa-globe'} />
                    </div>
                    <div>
                      <b
                        style={{ cursor: 'pointer' }}
                        title={d.name}
                        onClick={() => {
                          setDominio(d.name);
                          nav('/' + (s.level || 'utilizador') + '/dominios/' + encodeURIComponent(d.name));
                        }}
                      >
                        {/* o nome fica sempre numa só linha: a coluna alarga conforme o nome mais comprido (Silva, 20/10/2026) */}
                        {d.name}
                      </b>
                    </div>
                  </div>
                </td>
                <td data-t="SSL">{d.ssl === 'ok' ? <span className="tag ok">{t('Válido')}</span> : <span className="tag w">{t('Sem SSL')}</span>}</td>
                <td data-t={t('E-mails')}>{a.mails.filter((m) => m.dom === d.name).length}</td>
                <td data-t="PHP">{d.php}</td>
                <td data-t={t('Disco')} title={ajudaDisco}>{d.disk}</td>
                <td data-t={t('Estado')}>{d.status === 'ok' ? <span className="tag ok">{t('Ativo')}</span> : <span className="tag w">{t('Atenção')}</span>}</td>
                <td className="dt-acoes-linha" style={{ textAlign: 'right' }}>
                  <button
                    className="btn g sm btn-gerir-widget"
                    onClick={() => {
                      setDominio(d.name);
                      nav('/' + (s.level || 'utilizador') + '/dominios/' + encodeURIComponent(d.name));
                    }}
                  >
                    {t('Gerir')}
                  </button>
                </td>
              </tr>
            ))
          ) : (
            <tr>
              <td colSpan={7} className="empty">
                Nenhum domínio encontrado
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

/** "Domínio: x · muda-se no seletor em cima, à direita": o mesmo domínio que o seletor mostra nesta página */
export function IndicacaoDominio({ dominios, dominioUrl, emLinha = false }: { dominios?: Screen['dominios']; dominioUrl?: Screen['dominioUrl']; emLinha?: boolean }) {
  const { s, a, t } = useVH();
  const soSites = dominios === 'sites';
  const daPagina = a.domains.filter((d) => !soSites || (!d.soEmail && !d.soDominio)).map((d) => d.name);
  // o botão da página nunca fica sozinho (Silva, 21/10/2026): a indicação do domínio vai ao lado dele em todas as páginas, também nas do Admin
  if (!daPagina.length) return emLinha ? null : <span className="dom-ctx" />;
  const atual = dominioUrl?.d || (s.dominio && daPagina.includes(s.dominio) ? s.dominio : daPagina[0] || '');
  // `emLinha`: escrita por baixo do título do cartão (Domínios), dentro do texto que lá está
  if (emLinha)
    return (
      <span className="dom-ind">
        <i className="fa-solid fa-globe" /> <b>{atual}</b> <span>· {t('muda-se no seletor em cima, à direita')}</span>
      </span>
    );
  return (
    <p className="dom-ctx dom-ind">
      <i className="fa-solid fa-globe" /> <b>{atual}</b> <span>· {t('muda-se no seletor em cima, à direita')}</span>
    </p>
  );
}

/** A conta tem mais de um domínio (dos que o seletor mostra nesta página): só então a indicação do domínio faz falta (Silva, 21/10/2026) */
export function useVariosDominios(dominios?: Screen['dominios']): boolean {
  const { a } = useVH();
  const soSites = dominios === 'sites';
  return a.domains.filter((d) => !soSites || (!d.soEmail && !d.soDominio)).length > 1;
}

/** Põe `children` (o botão da página, ou o "Ações") na linha de cima do cartão principal, com a indicação do domínio à
 *  esquerda. Sem lugar no cartão (páginas sem cartão), não desenha nada. */
export function NoTopoCartao({
  children,
  daPagina = false,
  titulo,
  descTitulo,
  modelo,
}: {
  children: ReactNode;
  daPagina?: boolean;
  titulo?: string;
  descTitulo?: ReactNode;
  /** o botão da página posto pelo shell, no modelo de Domínios (Silva, 21/10/2026): título em cima, linha, e por baixo a
   *  descrição (ou instrução) da página por baixo do título, e o botão à direita, por baixo da linha */
  modelo?: { titulo: string; sub?: ReactNode };
}) {
  const topo = useContext(TopoCartao);
  const cons = useContext(ConsultaPagina);
  const { s, t } = useVH();
  const setOcupado = topo?.setOcupado;
  // um botão posto pela própria página (corpo): as tabelas já não levam o "Ações" para esta linha
  useEffect(() => {
    if (!daPagina || !setOcupado) return;
    setOcupado(true);
    return () => setOcupado(false);
  }, [daPagina, setOcupado]);
  const botoes = useRef<HTMLDivElement>(null);
  const temLugar = !!topo?.el;
  // telemóvel: cada botão ocupa metade da largura, mas um texto que não cabe nessa metade fica na largura toda (Silva,
  // 20/10/2026: "não forçar metade")
  useLayoutEffect(() => {
    const el = botoes.current;
    if (!el) return;
    const medir = () => {
      for (const b of Array.from(el.children) as HTMLElement[]) {
        delete b.dataset.larga;
        // largura do que está dentro do botão (ícone + texto) mais o espaço dos lados; se não cabe na metade, largura toda
        const r = document.createRange();
        r.selectNodeContents(b);
        const cs = getComputedStyle(b);
        const precisa = r.getBoundingClientRect().width + (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
        if (precisa > b.clientWidth - 1 || b.scrollWidth > b.clientWidth + 1) b.dataset.larga = '1';
      }
    };
    medir();
    const obs = new ResizeObserver(medir);
    obs.observe(el);
    return () => obs.disconnect();
  });
  if (!topo?.el || !temLugar) return null;
  if (modelo) {
    // título light e, logo por baixo (antes da linha), a instrução da página ou, não havendo, a descrição da barra de cima — que
    // por isso sai de lá; por baixo da linha fica só o botão (Silva, 21/10/2026)
    const sub = modelo.sub ?? (descFor(s) || undefined);
    return createPortal(
      <div className="card-topo card-topo-titulo card-topo-modelo">
        {sub ? (
          <div className="dom-ctx dom-titulo-bloco">
            <p className="dom-titulo">{modelo.titulo}</p>
            <p className="dom-sub">{sub}</p>
            <div className="card-topo-pag" ref={topo.setPag} />
          </div>
        ) : (
          <p className="dom-ctx dom-titulo">{modelo.titulo}</p>
        )}
        {/* com pesquisa, as opções (Tabs abaixo) ficam por baixo da linha, antes dela; sem pesquisa, ocupam o lugar dela, ao lado do botão */}
        {cons?.ativo === true && <div className="card-topo-opcoes" ref={topo.setOpcoes} />}
        <div className="card-topo-linha">
          {cons?.ativo === true ? (
            <div className="search dom-pesq">
              <i className="fa-solid fa-magnifying-glass" />
              <input value={cons.q} onChange={(e) => cons.setQ(e.target.value)} placeholder={t('Pesquisar')} aria-label={t('Pesquisar')} />
              {cons.q && <i className="fa-solid fa-xmark limpar" onClick={() => cons.setQ('')} />}
            </div>
          ) : (
            <div className="card-topo-opcoes na-linha" ref={topo.setOpcoes} />
          )}
          {cons?.ativo === 'junto' && (
            <div className="search dom-pesq dom-pesq-junto">
              <i className="fa-solid fa-magnifying-glass" />
              <input value={cons.q} onChange={(e) => cons.setQ(e.target.value)} placeholder={t('Pesquisar')} aria-label={t('Pesquisar')} />
              {cons.q && <i className="fa-solid fa-xmark limpar" onClick={() => cons.setQ('')} />}
            </div>
          )}
          <div className="card-topo-btns" ref={botoes}>
            {children}
          </div>
        </div>
      </div>,
      topo.el,
    );
  }
  return createPortal(
    <div className={'card-topo' + (titulo ? ' card-topo-titulo' : '')}>
      {titulo ? (
        descTitulo ? (
          <div className="dom-ctx dom-titulo-bloco">
            <p className="dom-titulo">{titulo}</p>
            <div className="dom-sub">{descTitulo}</div>
          </div>
        ) : (
          <p className="dom-ctx dom-titulo">{titulo}</p>
        )
      ) : (
        <IndicacaoDominio dominios={topo.dominios} dominioUrl={topo.dominioUrl} />
      )}
      <div className="card-topo-btns" ref={botoes}>
        {children}
      </div>
    </div>,
    topo.el,
  );
}
