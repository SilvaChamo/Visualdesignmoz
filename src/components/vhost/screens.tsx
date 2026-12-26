'use client';

// Ecrãs do painel (na maquete: o objeto P). Cada ecrã dá o título e os botões da barra de cima,
// e o conteúdo da página.
import { useSystemStatus } from '@/components/vhost/comuns/ServerStatusWidget';
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { useVH, type VH } from './context';
import { ajudaPagina, apiPagina, msgAvisos, msgNaoLidas, msgTodas, perfilAvisos, perfilDoisPassos, perfilGeral, perfilSenha, perfilSessoes, prefFicheiros, prefIdioma, prefTabelas, ticketsPagina } from './paginas/suporte';
import { contas, modelos, mover, novaConta, senhas } from './paginas/contas';
import { pacotes } from './paginas/pacotes';
import { estatisticasPagina, ficheirosPagina, infoSistemaPagina, logsPagina, perlPagina, recursosPagina, terminalPagina } from './paginas/sistema';
import { backupsPagina, chavesPagina, clamavPagina, cronPagina, gitPagina, handlersPagina, modsecPagina, protegidasPagina, sshPagina, wordpressPagina } from './paginas/avancado';
import { mensagemTodos } from './paginas/mensagem-todos';
import { forcaBrutaPagina } from './paginas/forca-bruta';
import { estadoContaPagina, segurancaContasPagina, segurancaSitesPagina } from './paginas/seguranca-contas';
import { processosPagina, servicosPagina } from './paginas/servidor-admin';
import { cronAdminPagina, filaEmailPagina, firewallPagina, ipsPagina, logsAdminPagina, monitorBdPagina, nameserversPagina, rastreioEmailPagina, resumoEmailPagina, usoContasPagina } from './paginas/admin-paginas';
import { atualizacoesPagina, backupSistemaPagina, backupsAdminPagina, basedirPagina, definicoesPagina, httpdPagina, importarContasPagina, manutencaoPagina, modsecAdminPagina, multiServidorPagina, netdataPagina, pacotesSistemaPagina, redisPagina, securityTxtPagina, softwarePagina, tlsServidorPagina, unitPagina } from './paginas/admin-paginas-2';
import { editorSistemaPagina, estatisticasAdminPagina, ticketsAdminPagina } from './paginas/admin-paginas-3';
import { backupsClientesPagina, estatisticasRevendaPagina, importarCpanelPagina, ipsRevendaPagina, securityTxtRevendaPagina, usoClientesPagina } from './paginas/revenda-paginas';
import { ligadosPagina } from './paginas/ligados';
import { sitesContasPagina } from './paginas/sites-contas';
import { diagnosticoPassagemPagina } from './paginas/diagnostico-passagem';
import { encomendasPagina } from './paginas/encomendas';
import { portfolioPagina } from './paginas/portfolio-admin';
import { ClientProductsHub } from '@/components/vhost/comuns/ClientProductsHub';
import { contabilidadePagina, contasEncomendasPagina, cotacaoPagina, gestaoEncomendasPagina } from './paginas/encomendas-admin';
import { calculadoraImportacaoPagina } from './paginas/calculadora-importacao';
import { renovacoesAdminPagina, renovacoesClientePagina } from './paginas/renovacoes';
import { quarentenaPagina } from './paginas/quarentena';
import { lixeiraPagina } from './paginas/lixeira';
import { facturacaoPagina } from './paginas/facturacao';
import { acessosPlanos } from './paginas/acessos';
import { catchAllPagina, emailPagina, feriasPagina, listasPagina, mailmarketingPagina, migracaoPagina, mxPagina, rastreioPagina, reencaminhamentosPagina, respostasPagina, roundcubePagina, spamPagina, webmailPagina } from './paginas/email';
import { apontadores, bdPagina, dnsPagina, dominios, ftpPagina, hotlink, phpPagina, phpmyadminPagina, redirecionamentos, sslPagina } from './paginas/dominios';
import { ThemeCustomizerView, temaBase } from './paginas/tema';
import { FEATS, GLOBAL, HX, HX_INFO, LEVELS, LOGIN_AS, MENU, PKGS, REMOVED, ROLE_INFO, ROLE_LEVELS, ROLES } from './generated/data';
import { findItem, gItem, pacoteDe, route, soDominioDe } from './state';
import { mbTexto } from './servidor';
import { emailPlanOfPackages } from '@/lib/email-plans';
import type { Lim } from './paginas/dados';
import type { HxState, Level, MenuItem, Role } from './types';
import { DaHomeCards, DomTable, HxCard, HxTag, MyAccountTool, RC, RI, ServerInfoCard, Stat, AtualizarEstado, Tool, UsersTable } from './ui';

export interface Crumb {
  t: string;
  path?: string;
}
export interface Screen {
  title: string;
  actions?: ReactNode;
  body: ReactNode;
  /** caminho na faixa por baixo da barra de cima (por defeito: só o título) */
  crumbs?: Crumb[];
  /** descrição curta por baixo do título da barra de cima, diferente da de dentro do cartão (Silva, 23/10/2026) */
  descBarra?: string;
  /** ícone antes do título na barra de cima (Silva, 23/10/2026) e a classe da cor (c1…c8, as do menu) */
  icone?: string;
  iconeCor?: string;
  /** descrição na barra de cima (por defeito: a da página, em DESC) */
  desc?: string;
  /** descrição com dados vivos, no lugar de desc (ex.: Mensagens — "Todas as mensagens | 3 por ler") */
  descEl?: ReactNode;
  /** instrução da página, escrita por baixo do título dentro do cartão (antes da linha), junto ao botão da página */
  subTitulo?: string;
  /** domínios do seletor nesta página: 'sites' = só os que têm site neste servidor (por defeito: todos) */
  dominios?: 'sites';
  /** página de um domínio que está no endereço: o seletor mostra esse domínio e, ao mudar, abre a mesma página do novo */
  dominioUrl?: { d: string; ir: (novo: string) => string };
  /** cartão à direita do cartão principal (ex.: números e botões de Contas de e-mail) */
  lado?: ReactNode;
  /** o corpo ocupa o lugar do cartão principal (VhostMail: sem a moldura de 24 px) */
  semCartao?: boolean;
  /** a página ocupa o ecrã todo: sem menu à esquerda, sem faixa de cima, sem caminho (VhostMail) */
  ecraInteiro?: boolean;
}
export type ScreenFn = (vh: VH) => Screen;

function SeeAll({ id }: { id: string }) {
  const { go, t } = useVH();
  return (
    <div style={{ marginTop: 14, textAlign: 'right' }}>
      <a onClick={() => go(id)} style={{ color: 'var(--red)', fontWeight: 700, fontSize: 13.5, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
        {t('Ver todas as contas')} <i className="fa-solid fa-chevron-right" style={{ fontSize: 11 }} />
      </a>
    </div>
  );
}

const newClientBtn = (vh: VH) => (
  <button className="btn r" onClick={() => vh.nav('/' + vh.s.level + '/novo-cliente')}>
    <i className="fa-solid fa-user-plus" />
    {vh.t('Novo cliente')}
  </button>
);

// ---------- Painéis iniciais (dados reais do servidor) ----------
/** limite em MB (null = sem limite) */
const limMb = (l?: Lim): number | null => (!l || l.unl ? null : (Number(l.v) || 0) * (l.unit === 'TB' ? 1024 * 1024 : l.unit === 'GB' ? 1024 : 1));
const limN = (l?: Lim): number | null => (!l || l.unl ? null : Number(l.v) || 0);
const pctDe = (v: number, max: number | null | undefined) => (max ? Math.min(100, Math.round((v / max) * 100)) : 0);
const gbTxt = (n: number) => String(n).replace('.', ',') + ' GB';
/** consumo real do CPU (medido no servidor); sem essa medida, a carga do último minuto a dividir pelos núcleos */
export const cpuServidor = (v: { cpuPct?: number; carga: [number, number, number]; cpus: number }) =>
  v.cpuPct != null && v.cpuPct >= 0 ? v.cpuPct : Math.min(100, Math.round((v.carga[0] / Math.max(1, v.cpus)) * 1000) / 10);

function AdminWidgets() {
  const { s, go, t } = useVH();
  const all = Object.entries(s.acc);
  const v = s.srv;
  const { data: vivo } = useSystemStatus();
  // o mesmo CPU do cartão do servidor e da janela de manutenção (leitura ao vivo partilhada)
  const cpuAgora = vivo?.cpu.usage ?? (v ? cpuServidor(v) : 0);
  // a mesma percentagem do cartão SERVIDOR da barra lateral (uma casa decimal, com vírgula), para os dois mostrarem o mesmo
  const discoPct = v && v.discoTotalGb ? String(Math.min(100, Math.round((v.discoUsadoGb / v.discoTotalGb) * 1000) / 10)).replace('.', ',') : '0';
  return (
    <div className="cols">
      <div className="da-main-card cols-main">
        <div className="stats">
          {/* sem limite (∞) a barra fica vazia: antes enchia com o número de contas (6 contas = 30 %, a vermelho) e dizia o que não era verdade */}
          <Stat title="Contas" v={all.length} m="/ ∞" p={0} />
          <Stat title="Revendedores" v={all.filter(([, a]) => a.role === 'revenda').length} m="/ ∞" p={0} />
          {/* números reais do servidor, explícitos (Silva, 14/10/2026): "41,8 GB de 300 GB" (a percentagem vai no título, para cada informação ficar numa linha), "13% de 6 núcleos" */}
          <Stat
            title={<>{t('Disco')}{v ? ' · ' + discoPct + '%' : ''}</>}
            uso
            v={v ? gbTxt(v.discoUsadoGb) : '—'}
            m={v ? 'de ' + gbTxt(v.discoTotalGb) : ''}
            p={v ? pctDe(v.discoUsadoGb, v.discoTotalGb) : 0}
          />
          <Stat title="Consumo CPU" uso acao={<AtualizarEstado />} v={v ? String(cpuAgora).replace('.', ',') + '%' : '—'} m={v ? 'de ' + v.cpus + ' núcleos' : ''} p={v ? cpuAgora : 0} />
        </div>
        <div className="stats-line" />
        <UsersTable rows={all} showCreator={false} />
        <SeeAll id="utilizadores" />
      </div>
      <div className="cols-side">
        <ServerInfoCard />
        <MyAccountTool />
        <Tool fa="fa-network-wired" c="c6" title="Zonas DNS" sub={s.dns.length + ' zonas no servidor'} onClick={() => go('dns')} />
        <Tool fa="fa-gears" c="c4" title="Serviços" sub={v ? v.servicos.filter((x) => x.ativo).length + ' de ' + v.servicos.length + ' ativos' : 'Estado e reinício'} onClick={() => go('servicos')} />
        <Tool fa="fa-user-lock" c="c1" title="Força bruta" sub="IPs bloqueados" onClick={() => go('forca-bruta')} />
      </div>
    </div>
  );
}

function RevendaWidgets() {
  const { s, me, a, go } = useVH();
  const mine = Object.entries(s.acc).filter(([u, x]) => x.creator === me && u !== me);
  const plano = s.db.rcustom[me] || s.db.rpkgs[a.pkg];
  const doms = mine.reduce((t, [, x]) => t + x.domains.length, 0);
  const disco = mine.reduce((t, [, x]) => t + (x.discoMb || 0), 0);
  const bw = mine.reduce((t, [, x]) => t + (x.bwMb || 0), 0);
  const maxU = limN(plano?.lim.users);
  const maxD = limN(plano?.lim.domains);
  const maxDisco = limMb(plano?.lim.disk);
  const maxBw = limMb(plano?.lim.bw);
  return (
    <div className="cols">
      <div className="da-main-card cols-main">
        <div className="stats">
          <Stat title="Clientes" uso v={mine.length} m={'/ ' + (maxU ?? '∞')} p={pctDe(mine.length, maxU)} />
          <Stat title="Domínios dos clientes" uso v={doms} m={'/ ' + (maxD ?? '∞')} p={pctDe(doms, maxD)} />
          <Stat title="Disco usado" uso v={mbTexto(disco)} m={'/ ' + (maxDisco ? mbTexto(maxDisco) : '∞')} p={pctDe(disco, maxDisco)} />
          <Stat title="Tráfego este mês" uso v={mbTexto(bw)} m={'/ ' + (maxBw ? mbTexto(maxBw) : '∞')} p={pctDe(bw, maxBw)} />
        </div>
        <div className="stats-line" />
        <UsersTable rows={mine} showCreator={false} />
        <SeeAll id="clientes" />
      </div>
      <div className="cols-side">
        <MyAccountTool />
        <Tool fa="fa-boxes-stacked" c="c4" title="Pacotes de cliente" sub="Limites e funcionalidades" onClick={() => go('pacotes')} />
        <Tool fa="fa-network-wired" c="c6" title="Zonas DNS" sub="Domínios dos clientes" onClick={() => go('dns')} />
        <Tool fa="fa-life-ring" c="c1" title="Tickets" sub="Pedidos dos clientes" onClick={() => go('tickets')} />
      </div>
    </div>
  );
}

function UserWidgets() {
  const vh = useVH();
  const { s, me, a, go, hasFeat } = vh;
  const p = pacoteDe(s, me);
  const maxDom = limN(p?.lim.domains);
  // plano de e-mail: os limites são os do plano comprado (contas e espaço das caixas), não os do pacote do servidor
  const plano = emailPlanOfPackages(a.hpkg, a.pkg);
  const maxMail = plano ? plano.accounts : limN(p?.lim.emails);
  const discoLimMb = plano ? plano.storageGb * 1024 : a.discoLimMb;
  const discoMb = plano ? a.mails.reduce((n, m) => n + m.used, 0) : a.discoMb || 0;
  return (
    <div className="cols">
      <div className="da-main-card cols-main">
        <div className="stats">
          <Stat title="Espaço em disco" uso v={plano ? mbTexto(discoMb) : a.disk} m={'/ ' + (discoLimMb ? mbTexto(discoLimMb) : '∞')} p={pctDe(discoMb, discoLimMb)} />
          <Stat title="Tráfego este mês" uso v={mbTexto(a.bwMb || 0)} m={'/ ' + (a.bwLimMb ? mbTexto(a.bwLimMb) : '∞')} p={pctDe(a.bwMb || 0, a.bwLimMb)} />
          <Stat title="Domínios" uso v={a.domains.length} m={'/ ' + (maxDom ?? '∞')} p={pctDe(a.domains.length, maxDom)} />
          <Stat title="Contas de e-mail" uso v={a.mails.length} m={'/ ' + (maxMail ?? '∞')} p={pctDe(a.mails.length, maxMail)} />
        </div>
        <div className="stats-line" />
        <DomTable recuoInicial />
      </div>
      <div className="cols-side">
        {/* atalhos só para as páginas que o plano da conta deixa ver (Admin › Acessos por plano) */}
        {hasFeat(undefined, 'email') && <Tool fa="fa-envelope" c="c2" title="Criar conta de e-mail" sub="Novo endereço no seu domínio" onClick={() => vh.nav('/utilizador/email/nova')} />}
        {hasFeat(undefined, 'backups') && <Tool fa="fa-box-archive" c="c8" title="Cópias de segurança" sub="Ver e criar cópias da conta" onClick={() => go('backups')} />}
        <Tool fa="fa-key" c="c4" title="Mudar palavra-passe" sub="A de entrada no painel" onClick={() => vh.nav('/perfil/senha')} />
        {hasFeat('wordpress', 'wordpress') && <Tool fa="fa-brands fa-wordpress" c="c2" title="Instalar WordPress" sub="Pronto em 1 minuto" onClick={() => go('wordpress')} />}
        {hasFeat(undefined, 'tickets') && <Tool fa="fa-life-ring" c="c1" title="Abrir pedido de suporte" sub="Resposta em até 2h" onClick={() => go('tickets')} />}
      </div>
    </div>
  );
}

const home =
  (title: string, Widgets: () => ReactNode, actions: (vh: VH) => ReactNode): ScreenFn =>
  (vh) => ({ title, actions: actions(vh), body: vh.s.dashTab === 'menu' ? <DaHomeCards /> : <Widgets /> });

/** Início de quem só tem domínio (sem conta no servidor): os 4 cartões em cima e, por baixo, os serviços que lhe faltam (Silva, 24/10/2026) */
function InicioSoDominio() {
  const vh = useVH();
  return (
    <div className="tw-livre inicio-so-dominio">
      <ClientProductsHub
        displayName={vh.s.pessoa?.nome}
        sessionUser={vh.s.pessoa?.email}
        onNavigate={(secao) => {
          if (secao === 'transferir') vh.nav('/utilizador/dominios/transferir');
          else if (secao === 'dns' || secao === 'php' || secao === 'wordpress') vh.go(secao);
          else if (secao === 'facturas' || secao === 'minhas-compras') vh.go('facturacao');
          else window.location.href = '/cliente';
        }}
      />
    </div>
  );
}
/** Início de quem comprou e ainda espera (Silva, 29/10/2026): o estado do pedido, com o painel do pacote pago já à vista mas as
 *  configurações fechadas. Por M-Pesa/Transferência espera a confirmação da equipa; por cartão ou saldo, só os segundos que o
 *  servidor demora a criar a conta. Em qualquer dos casos o painel volta a ler sozinho e abre assim que o serviço está pronto. */
function InicioAguarda() {
  const vh = useVH();
  const aguarda = vh.a.aguarda;
  const recarregar = useRef(vh.recarregar);
  useEffect(() => {
    recarregar.current = vh.recarregar;
  });
  useEffect(() => {
    const id = setInterval(() => void recarregar.current(true), 8000);
    return () => clearInterval(id);
  }, []);
  const preparacao = aguarda?.motivo === 'preparacao';
  return (
    <div className="tw-livre inicio-so-dominio">
      <div className="mb-5 flex items-start gap-3 rounded border border-amber-200 bg-amber-50 p-4 dark:border-amber-900/50 dark:bg-amber-950/30">
        <i className={'fa-solid mt-0.5 text-amber-600 ' + (preparacao ? 'fa-gears' : 'fa-hourglass-half')} />
        <div>
          <p className="text-sm font-bold text-amber-900 dark:text-amber-200">
            {vh.t(preparacao ? 'A preparar o seu serviço' : 'A aguardar a confirmação do pagamento')}
            {aguarda?.plano ? ` — ${aguarda.plano}` : ''}
          </p>
          <p className="mt-1 text-xs text-amber-800 dark:text-amber-300">
            {vh.t(
              preparacao
                ? 'O pagamento foi confirmado. O servidor está a criar o seu plano e as configurações abrem aqui dentro de instantes.'
                : 'As configurações do seu plano estão no menu, mas só abrem quando a nossa equipa confirmar o pagamento. Se ainda não enviou o comprovativo, faça-o no pedido pendente abaixo.',
            )}
          </p>
        </div>
      </div>
      <ClientProductsHub
        displayName={vh.s.pessoa?.nome}
        sessionUser={vh.s.pessoa?.email}
        semOfertas={!soDominioDe(vh.s)}
        onProductsChanged={() => void vh.recarregar(true)}
        onNavigate={(secao) => {
          if (secao === 'facturas' || secao === 'minhas-compras') vh.go('facturacao');
          else if (secao === 'transferir') vh.nav('/utilizador/dominios/transferir');
          else vh.go('inicio');
        }}
      />
    </div>
  );
}

const inicioUtilizador: ScreenFn = (vh) => {
  const soDominio = soDominioDe(vh.s);
  return {
    title: 'Painel',
    actions: (
      <button className="btn r" onClick={() => vh.nav('/utilizador/dominios/novo')}>
        <i className="fa-solid fa-plus" />
        {vh.t('Adicionar domínio')}
      </button>
    ),
    body: vh.s.dashTab === 'menu' ? <DaHomeCards /> : vh.a.aguarda ? <InicioAguarda /> : soDominio ? <InicioSoDominio /> : <UserWidgets />,
  };
};

// ---------- Domínios e e-mail ----------

// ---------- Ecrãs previstos e sem acesso ----------
export const placeholder: ScreenFn = (vh) => {
  const { s, t } = vh;
  const it = (GLOBAL[s.page] ? gItem(s) : findItem(s.level, s.page)) as MenuItem;
  return {
    title: it.t,
    body: (
      <>
        {s.notes && it.note && (
          <div className="note">
            <i className="fa-solid fa-circle-info" style={{ color: 'var(--red)' }} /> {it.note}
          </div>
        )}
        {s.notes && (
          <div className="rinfo">
            <HxCard hx={it.hx} />
          </div>
        )}
        <div className="card" style={{ marginBottom: 14, background: 'var(--soft)' }}>
          <b>{t('Funcionalidades previstas')}</b>
        </div>
        <div className="feat">
          {it.f.map((x) => (
            <div key={x}>
              <i className="fa-solid fa-circle-check" />
              <span>{x}</span>
            </div>
          ))}
        </div>
      </>
    ),
  };
};

export const denyScreen: ScreenFn = (vh) => {
  const { s, a, me, t, allowed, setLevel } = vh;
  const d = s.deny!;
  if (d.type === 'nivel')
    return {
      title: 'Sem acesso',
      body: (
        <div className="deny">
          <div className="ic c1">
            <i className="fa-solid fa-lock" />
          </div>
          <h1>{t('Sem acesso a esta área')}</h1>
          <p>
            A conta <b>{me}</b> é <b>{ROLES[a.role]}</b> e não pode abrir o nível <b>{LEVELS[d.lv]}</b>.<br />
            Profissionais e clientes só veem o nível Utilizador; revendedores veem Revenda e Utilizador; administradores veem Admin e Utilizador.
          </p>
          <button className="btn r" onClick={() => setLevel(allowed[0])}>
            {t('Ir para o meu painel')}
          </button>
        </div>
      ),
    };
  if (d.type === 'aguarda') {
    const motivo = a.aguarda?.motivo;
    return {
      title: 'A aguardar',
      body: (
        <div className="deny">
          <div className="ic c4">
            <i className={'fa-solid ' + (motivo === 'preparacao' ? 'fa-gears' : 'fa-hourglass-half')} />
          </div>
          <h1>{t(motivo === 'preparacao' ? 'A preparar o seu serviço' : 'A aguardar a confirmação do pagamento')}</h1>
          <p>
            {motivo === 'preparacao'
              ? t('O pagamento foi confirmado e o servidor está a criar o seu plano. Esta página abre sozinha dentro de instantes.')
              : t('Assim que a nossa equipa confirmar o comprovativo, abre o acesso às configurações do seu plano.')}
            <br />
            {t('Entretanto pode acompanhar o pedido e falar com o suporte.')}
          </p>
          <button className="btn r" onClick={() => vh.go('inicio')}>
            {t('Ver o estado do pedido')}
          </button>
        </div>
      ),
    };
  }
  if (d.type === 'pacote')
    return {
      title: 'Não incluído no pacote',
      body: (
        <div className="deny">
          <div className="ic c4">
            <i className="fa-solid fa-box" />
          </div>
          <h1>{t('Não incluído no seu pacote')}</h1>
          <p>
            O pacote <b>{a.pkg}</b> não inclui <b>{FEATS[d.it.feat!]}</b>.<br />
            No painel este item nem aparece no menu desta conta.
          </p>
          <button className="btn r" onClick={() => setLevel('utilizador')}>
            {t('Voltar ao painel')}
          </button>
        </div>
      ),
    };
  return {
    title: 'Página não encontrada',
    body: (
      <div className="deny">
        <div className="ic c8">
          <i className="fa-solid fa-circle-question" />
        </div>
        <h1>{t('Página não encontrada')}</h1>
        <p>Este endereço não existe no painel.</p>
        <button className="btn r" onClick={() => setLevel(allowed[0])}>
          {t('Ir para o meu painel')}
        </button>
      </div>
    ),
  };
};

// ---------- Ecrãs só da maquete: níveis e mapa de rotas ----------
const LEVEL_KEYS = Object.keys(LEVELS) as Level[];
const HX_KEYS = Object.keys(HX) as HxState[];
const ALL_ITEMS = LEVEL_KEYS.flatMap((l) => MENU[l].flatMap(([, i]) => i));

function Tick({ on }: { on: boolean }) {
  return on ? (
    <span className="yes">
      <i className="fa-solid fa-check" /> Sim
    </span>
  ) : (
    <span className="no">—</span>
  );
}

function NiveisBody() {
  const { nav } = useVH();
  const count = (lv: Level) => MENU[lv].reduce((t, [, i]) => t + i.length, 0);
  const hxCount = (s: HxState) => ALL_ITEMS.filter((it) => it.hx.s === s).length;
  const pkgs = Object.keys(PKGS).filter((p) => p !== 'Completo');
  return (
    <>
      <div className="note">
        Há <b>quatro tipos de conta</b> e <b>três níveis</b> (painéis): Admin, Revenda e Utilizador (as funcionalidades da própria conta: domínios, e-mail, DNS, ficheiros…).
        <br />
        Só <b>Administrador</b> e <b>Revendedor</b> têm parte de gestão; <b>Profissional</b> e <b>Cliente</b> só têm funcionalidades — a diferença entre eles é o pacote (o Profissional tem site, o
        Cliente só e-mail/domínio), como no site atual.
        <br />
        Como no painel anterior, o nível Admin já inclui tudo o que um revendedor faz, e o administrador cria contas de qualquer tipo e muda o tipo de uma conta (“Mudar tipo”) em Todos os
        utilizadores.
        <br />
        <b>Entrar como</b> é outra coisa: é abrir o painel de <i>outra</i> pessoa (aparece o botão “Voltar ao painel de administração” na barra de cima).
      </div>
      <div className="tbl" style={{ marginBottom: 26 }}>
        <table>
          <thead>
            <tr>
              <th>Tipo de conta</th>
              <th>Painel Admin</th>
              <th>Painel Revenda</th>
              <th>Painel Utilizador (a sua conta)</th>
              <th>Entrar como…</th>
            </tr>
          </thead>
          <tbody>
            {(Object.keys(ROLES) as Role[]).map((r) => (
              <tr key={r}>
                <td>
                  <div className="cell">
                    <div className={'ic ' + RC[r]}>
                      <i className={'fa-solid ' + RI[r]} />
                    </div>
                    <div>
                      <b>{ROLES[r]}</b>
                      <span style={{ whiteSpace: 'normal', display: 'block', maxWidth: 300 }}>{ROLE_INFO[r]}</span>
                    </div>
                  </div>
                </td>
                {LEVEL_KEYS.map((l) => (
                  <td key={l}>
                    {r === 'admin' && l === 'revenda' ? (
                      <span className="yes">
                        <i className="fa-solid fa-check" /> Incluído no Admin
                      </span>
                    ) : (
                      <Tick on={ROLE_LEVELS[r].includes(l)} />
                    )}
                  </td>
                ))}
                <td>{LOGIN_AS[r]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="stats">
        {LEVEL_KEYS.map((l) => (
          <Stat key={l} title={'Ecrãs no nível ' + LEVELS[l]} v={count(l)} m="no menu" p={count(l) * 2} />
        ))}
      </div>
      <div className="sec">
        <h3>O que o servidor já faz</h3>
        <a onClick={() => nav('/mapa')}>Ver ecrã a ecrã</a>
      </div>
      <p style={{ color: 'var(--muted)', margin: '-6px 0 12px' }}>
        O painel fala com o servidor pela API. Onde o servidor não chega, o painel completa (base de dados própria ou agente no servidor).
      </p>
      <div className="stats">
        {HX_KEYS.map((s) => (
          <div className="card stat" key={s}>
            <small>
              <HxTag s={s} />
            </small>
            <strong>
              {hxCount(s)} <span>de {ALL_ITEMS.length} ecrãs</span>
            </strong>
            <div className="bar">
              <span style={{ width: Math.round((hxCount(s) / ALL_ITEMS.length) * 100) + '%' }} />
            </div>
            <p style={{ color: 'var(--muted)', fontSize: 13, marginTop: 10, lineHeight: 1.45 }}>{HX_INFO[s]}</p>
          </div>
        ))}
      </div>
      <div className="sec">
        <h3>O que o pacote do cliente liga e desliga</h3>
      </div>
      <p style={{ color: 'var(--muted)', margin: '-6px 0 12px' }}>
        No nível Utilizador, o menu esconde o que o pacote não inclui (como no painel anterior). Experimente entrar como <b>Cliente B</b> (pacote Só e-mail).
      </p>
      <div className="tbl">
        <table>
          <thead>
            <tr>
              <th>Funcionalidade</th>
              {pkgs.map((p) => (
                <th key={p}>{p}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Object.entries(FEATS).map(([k, label]) => (
              <tr key={k}>
                <td className="wrap" style={{ color: 'var(--ink)', fontSize: 14 }}>
                  {label}
                </td>
                {pkgs.map((p) => (
                  <td key={p}>
                    <Tick on={PKGS[p].includes(k)} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function HxCell({ h }: { h: MenuItem['hx'] }) {
  return (
    <td className="wrap">
      <HxTag s={h.s} />
      {h.n && <div style={{ marginTop: 6 }}>{h.n}</div>}
      {h.cmd && (
        <div style={{ marginTop: 6 }}>
          <code>{h.cmd}</code>
        </div>
      )}
    </td>
  );
}

type MapRow = { k: string; cells: ReactNode };
type MapGroup = { title: string; rows: MapRow[] };

function MapTable({ groups, filter }: { groups: MapGroup[]; filter: string }) {
  return (
    <div className="tbl" style={{ marginBottom: 24 }}>
      <table className="map">
        <colgroup>
          <col style={{ width: '24%' }} />
          <col style={{ width: '20%' }} />
          <col style={{ width: '18%' }} />
          <col />
        </colgroup>
        <thead>
          <tr>
            <th>Ecrã</th>
            <th>Endereço no painel</th>
            <th>Equivalente no painel anterior</th>
            <th>No servidor</th>
          </tr>
        </thead>
        <tbody>
          {groups.map((g) => {
            const vis = g.rows.filter((r) => !filter || r.k.includes(filter));
            // esconde o título do grupo quando nenhum ecrã do grupo ficou visível
            if (!vis.length) return null;
            return [
              <tr className="grp" key={g.title}>
                <td colSpan={4}>{g.title}</td>
              </tr>,
              ...vis.map((r) => <tr key={r.k}>{r.cells}</tr>),
            ];
          })}
        </tbody>
      </table>
    </div>
  );
}

function MapaBody() {
  const { nav } = useVH();
  const [filter, setFilter] = useState('');
  const row = (lv: Level, g: string, it: MenuItem): MapRow => {
    const r = route(lv, it.id);
    const notes = [it.opt ? 'Opcional' : '', it.feat ? 'Depende do pacote: ' + FEATS[it.feat] : '', it.note || ''].filter(Boolean).join(' · ');
    return {
      k: (g + ' ' + it.t + ' ' + r + ' ' + it.da + ' ' + HX[it.hx.s] + ' ' + it.hx.cmd).toLowerCase(),
      cells: (
        <>
          <td>
            <b>{it.t}</b>
            {notes && <div style={{ color: 'var(--muted)', fontSize: 12, whiteSpace: 'normal', maxWidth: 220 }}>{notes}</div>}
          </td>
          <td>
            <a className="rt" onClick={() => nav(r)}>
              <code>{r}</code>
            </a>
          </td>
          <td className="wrap">
            <code>{it.da}</code>
          </td>
          <HxCell h={it.hx} />
        </>
      ),
    };
  };
  const globals = Object.entries(GLOBAL).filter(([, g]) => g.sub);
  const removed = REMOVED.filter((r) => !filter || (r.t + ' ' + r.da).toLowerCase().includes(filter));
  return (
    <>
      <div className="toolbar">
        <span style={{ color: 'var(--muted)', fontSize: 13 }}>Clique num endereço para abrir o ecrã. Se a conta atual não tiver acesso, aparece “Sem acesso”.</span>
      </div>
      <div className="toolbar">
        {HX_KEYS.map((s) => (
          <span key={s} className={'tag hx-' + s} style={{ cursor: 'pointer' }} onClick={() => setFilter(HX[s].toLowerCase())}>
            {HX[s]}
          </span>
        ))}
        <a className="rt" style={{ fontSize: 13, fontWeight: 700 }} onClick={() => setFilter('')}>
          Mostrar tudo
        </a>
      </div>
      {LEVEL_KEYS.map((lv) => (
        <Fragment key={lv}>
          <div className="sec">
            <h3>Nível {LEVELS[lv]}</h3>
            <span style={{ color: 'var(--muted)', fontSize: 13 }}>
              endereços começam por <code>/{lv}</code>
            </span>
          </div>
          <MapTable filter={filter} groups={MENU[lv].map(([g, items]) => ({ title: g, rows: items.map((it) => row(lv, g, it)) }))} />
        </Fragment>
      ))}
      <div className="sec">
        <h3>Barra de ícones (comuns a todos os níveis)</h3>
      </div>
      <MapTable
        filter={filter}
        groups={globals.map(([id, g]) => ({
          title: g.t,
          rows: g.sub!.map((x) => ({
            k: (g.t + ' ' + x.t + ' ' + x.da + ' ' + HX[x.hx.s]).toLowerCase(),
            cells: (
              <>
                <td>
                  <b>{x.t}</b>
                </td>
                <td>
                  <a className="rt" onClick={() => nav('/' + id + '/' + x.id)}>
                    <code>
                      /{id}/{x.id}
                    </code>
                  </a>
                </td>
                <td className="wrap">
                  <code>{x.da}</code>
                </td>
                <HxCell h={x.hx} />
              </>
            ),
          })),
        }))}
      />
      <div className="sec">
        <h3>Não passam para este painel</h3>
      </div>
      <div className="tbl">
        <table>
          <thead>
            <tr>
              <th>Ecrã do painel anterior</th>
              <th>Rotas</th>
              <th>Motivo</th>
            </tr>
          </thead>
          <tbody>
            {removed.map((r) => (
              <tr key={r.t}>
                <td>
                  <b>{r.t}</b>
                </td>
                <td className="wrap">
                  <code>{r.da}</code>
                </td>
                <td className="wrap">{r.why}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

// Personalizar painel (paginas/tema.tsx) — caminho por subpágina; em Preferências → Aparência fica dentro de /preferencias/aparencia
function temaScreen(vh: VH): Screen {
  const { s } = vh;
  const basePath = temaBase(s);
  const sub0 = s.sub[0];
  const sub1 = s.sub[1];

  const crumbs: Crumb[] = [];
  if (sub0 === 'cores') {
    crumbs.push({ t: 'Personalizar painel', path: basePath });
    crumbs.push({ t: 'Cores dos Componentes (V-Host Colors)', path: basePath + '/cores' });
    if (sub1 === 'editor') crumbs.push({ t: 'Editor de Componentes' });
    else if (sub1 === 'presets') crumbs.push({ t: 'Temas das Marcas' });
    else if (sub1 === 'custom_hex') crumbs.push({ t: 'Hex Personalizado' });
  } else if (sub0 === 'layout') {
    crumbs.push({ t: 'Personalizar painel', path: basePath });
    crumbs.push({ t: 'Layout e Cantos' });
  } else if (sub0 === 'aparencia') {
    crumbs.push({ t: 'Personalizar painel', path: basePath });
    crumbs.push({ t: 'Modo de Exibição' });
  } else if (sub0 === 'marca') {
    crumbs.push({ t: 'Personalizar painel', path: basePath });
    crumbs.push({ t: 'Marca e Logótipo' });
  } else {
    crumbs.push({ t: 'Personalizar painel' });
  }

  return {
    title: 'Personalizar painel',
    crumbs,
    body: <ThemeCustomizerView key={vh.me} />,
  };
}

// ---------- Registo dos ecrãs (chave: "nivel/ecra" ou id da barra de ícones) ----------
export const SCREENS: Record<string, ScreenFn> = {
  'admin/inicio': home('Painel do servidor', AdminWidgets, newClientBtn),
  'revenda/inicio': home('Painel de revenda', RevendaWidgets, newClientBtn),
  // botão principal do topo: com a cor do tema e a altura dos outros (como "Novo cliente" no Admin)
  'utilizador/inicio': inicioUtilizador,
  'utilizador/estado-conta': estadoContaPagina,
  // Gestão de domínios (disponível nos 3 painéis/níveis: admin, revenda e utilizador)
  'admin/dominios': dominios,
  'revenda/dominios': dominios,
  'utilizador/dominios': dominios,
  'admin/dns': dnsPagina,
  'revenda/dns': dnsPagina,
  'utilizador/dns': dnsPagina,
  'admin/ssl': sslPagina,
  'revenda/ssl': sslPagina,
  'utilizador/ssl': sslPagina,
  'admin/ftp': ftpPagina,
  'revenda/ftp': ftpPagina,
  'utilizador/ftp': ftpPagina,
  'admin/bd': bdPagina,
  'revenda/bd': bdPagina,
  'utilizador/bd': bdPagina,
  'admin/apontadores': apontadores,
  'revenda/apontadores': apontadores,
  'utilizador/apontadores': apontadores,
  'admin/redirecionamentos': redirecionamentos,
  'revenda/redirecionamentos': redirecionamentos,
  'utilizador/redirecionamentos': redirecionamentos,
  'admin/hotlink': hotlink,
  'revenda/hotlink': hotlink,
  'utilizador/hotlink': hotlink,
  'admin/php': phpPagina,
  'revenda/php': phpPagina,
  'utilizador/php': phpPagina,
  'admin/phpmyadmin': phpmyadminPagina,
  'revenda/phpmyadmin': phpmyadminPagina,
  'utilizador/phpmyadmin': phpmyadminPagina,
  // E-mail e Extras (páginas copiadas do DirectAdmin — ver paginas/email.tsx)
  'utilizador/email': emailPagina,
  'utilizador/reencaminhamentos': reencaminhamentosPagina,
  'utilizador/respostas': respostasPagina,
  'utilizador/ferias': feriasPagina,
  'utilizador/spam': spamPagina,
  'utilizador/listas': listasPagina,
  'utilizador/mx': mxPagina,
  'utilizador/rastreio': rastreioPagina,
  'utilizador/imapsync': migracaoPagina,
  'utilizador/webmail': webmailPagina,
  'utilizador/roundcube': roundcubePagina,
  'utilizador/mailmarketing': mailmarketingPagina,
  // Avançado (páginas copiadas do DirectAdmin — ver paginas/avancado.tsx; o Catch-all está em paginas/email.tsx)
  'utilizador/handlers': handlersPagina,
  'utilizador/catch-all': catchAllPagina,
  'utilizador/backups': backupsPagina,
  'utilizador/cron': cronPagina,
  'utilizador/chaves-login': chavesPagina,
  'utilizador/pastas-protegidas': protegidasPagina,
  'utilizador/ssh': sshPagina,
  'utilizador/modsecurity': modsecPagina,
  'utilizador/git': gitPagina,
  'utilizador/wordpress': wordpressPagina,
  'utilizador/clamav': clamavPagina,
  // Sistema e ficheiros (ver paginas/sistema.tsx)
  'utilizador/ficheiros': ficheirosPagina,
  'utilizador/terminal': terminalPagina,
  'utilizador/perl': perlPagina,
  'utilizador/info-sistema': infoSistemaPagina,
  'utilizador/estatisticas': estatisticasPagina,
  'utilizador/logs-site': logsPagina,
  'utilizador/recursos': recursosPagina,
  // Gestão de contas (páginas copiadas do DirectAdmin — ver paginas/ e VisualHost/04-da-gestao-de-contas.md)
  'admin/novo-cliente': novaConta,
  'admin/utilizadores': contas('todos'),
  'admin/meus-clientes': contas('meus'),
  'admin/pacotes': pacotes('cliente'),
  'admin/mover': mover,
  'admin/modelos-mensagem': modelos,
  'admin/senhas': senhas,
  'admin/forca-bruta': forcaBrutaPagina,
  'admin/seguranca-contas': segurancaContasPagina,
  'revenda/seguranca-contas': segurancaSitesPagina,
  'admin/processos': processosPagina,
  'admin/servicos': servicosPagina,
  'admin/recursos': usoContasPagina,
  'admin/nameservers': nameserversPagina,
  'admin/ips': ipsPagina,
  'admin/cron': cronAdminPagina,
  'admin/monitor-bd': monitorBdPagina,
  'admin/fila-email': filaEmailPagina,
  'admin/resumo-email': resumoEmailPagina,
  'admin/rastreio-email': rastreioEmailPagina,
  'admin/logs': logsAdminPagina,
  'admin/firewall': firewallPagina,
  'admin/software': softwarePagina,
  'admin/atualizacoes': atualizacoesPagina,
  'admin/pacotes-sistema': pacotesSistemaPagina,
  'admin/tls-servidor': tlsServidorPagina,
  'admin/definicoes': definicoesPagina,
  'admin/multi-servidor': multiServidorPagina,
  'admin/backups': backupsAdminPagina,
  'admin/backup-sistema': backupSistemaPagina,
  'admin/httpd': httpdPagina,
  'admin/php-basedir': basedirPagina,
  'admin/security-txt': securityTxtPagina,
  'admin/modsecurity': modsecAdminPagina,
  'admin/importar-contas': importarContasPagina,
  'admin/manutencao': manutencaoPagina,
  'admin/redis': redisPagina,
  'admin/nginx-unit': unitPagina,
  'admin/netdata': netdataPagina,
  'admin/estatisticas': estatisticasAdminPagina,
  'admin/editor-sistema': editorSistemaPagina,
  'admin/tickets': ticketsAdminPagina,
  'admin/ligados': ligadosPagina,
  'admin/sites-contas': sitesContasPagina,
  'admin/diagnostico-passagem': diagnosticoPassagemPagina,
  'admin/acessos': acessosPlanos,
  'admin/mensagem-todos': mensagemTodos,
  'admin/gestao-encomendas': gestaoEncomendasPagina,
  'admin/contabilidade': contabilidadePagina,
  'admin/contas-encomendas': contasEncomendasPagina,
  'admin/calculadora': calculadoraImportacaoPagina,
  'admin/cotacao': cotacaoPagina,
  'admin/portfolio': portfolioPagina,
  'admin/renovacoes': renovacoesAdminPagina,
  'utilizador/renovacoes': renovacoesClientePagina,
  'admin/quarentena': quarentenaPagina,
  'admin/lixeira': lixeiraPagina,
  'admin/revendedores': contas('revenda'),
  'admin/profissionais': contas('profissional'),
  'admin/pacotes-revenda': pacotes('revenda'),
  'admin/administradores': contas('admin'),
  'revenda/novo-cliente': novaConta,
  'revenda/clientes': contas('meus'),
  'revenda/pacotes': pacotes('cliente'),
  'revenda/senhas': senhas,
  'revenda/modelos-mensagem': modelos,
  'admin/tema': temaScreen,
  'revenda/tema': temaScreen,
  // menu Admin do revendedor: só os clientes da revenda
  'revenda/recursos': usoClientesPagina,
  'revenda/estatisticas': estatisticasRevendaPagina,
  'revenda/backups': backupsClientesPagina,
  'revenda/tickets': ticketsAdminPagina,
  'revenda/mensagem-todos': mensagemTodos,
  'revenda/ips': ipsRevendaPagina,
  'revenda/importar-contas': importarCpanelPagina,
  'revenda/nameservers': nameserversPagina,
  'revenda/diagnostico-passagem': diagnosticoPassagemPagina,
  'revenda/security-txt': securityTxtRevendaPagina,
  'preferencias/aparencia': temaScreen,
  'preferencias/idioma': prefIdioma,
  'preferencias/tabelas': prefTabelas,
  'preferencias/ficheiros': prefFicheiros,
  'perfil/geral': perfilGeral,
  'perfil/senha': perfilSenha,
  'perfil/sessoes': perfilSessoes,
  'perfil/dois-passos': perfilDoisPassos,
  'perfil/notificacoes': perfilAvisos,
  'mensagens-sistema/todas': msgTodas,
  'mensagens-sistema/nao-lidas': msgNaoLidas,
  'mensagens-sistema/avisos': msgAvisos,
  'utilizador/ajuda': ajudaPagina,
  'utilizador/tickets': ticketsPagina,
  'utilizador/api': apiPagina,
  'utilizador/encomendas': encomendasPagina,
  'utilizador/facturacao': facturacaoPagina,
  niveis: () => ({ title: 'Níveis e acessos', body: <NiveisBody /> }),
  mapa: () => ({ title: 'Mapa de rotas', body: <MapaBody /> }),
};
