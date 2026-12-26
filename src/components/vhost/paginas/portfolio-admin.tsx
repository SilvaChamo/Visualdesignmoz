'use client';

// Portfólio público (/portfolio): Admin › Portfólio e o item «Adicionar ao portfólio» do menu «⋯» de cada domínio
// e subdomínio. Só o Silva grava. Dados em /api/vhost/portfolio.
import { useCallback, useEffect, useState } from 'react';
import type { VH } from '../context';
import { useVH } from '../context';
import type { ScreenFn } from '../screens';
import { DESC, EN, MENU } from '../generated/data';
import { DASHBOARDS, eTrabalho, SERVICOS_PORTFOLIO } from '@/lib/portfolio-dono';
import type { PortfolioSite } from '@/lib/portfolio-sites';
import { DataTable } from './componentes';
import { Confirmar } from './pacotes';

export function nomeDoSubdominio(nome: string): string {
  const parte = nome.split('.')[0] || nome;
  return parte.charAt(0).toUpperCase() + parte.slice(1);
}

/** Grava um site do portfólio (novo ou alterado). Devolve true se o servidor aceitou. */
export async function gravarPortfolio(vh: VH, corpo: Record<string, unknown>, ok: string): Promise<boolean> {
  const r = await fetch('/api/vhost/portfolio', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) });
  const j = (await r.json().catch(() => ({}))) as { erro?: string };
  if (!r.ok) {
    vh.toast(j.erro || 'Não foi possível gravar no portfólio.');
    return false;
  }
  vh.toast(ok);
  return true;
}

/** Janela de adicionar ou editar um trabalho do portfólio */
export function PortfolioNovo({ dominio = '', nome = '', site }: { dominio?: string; nome?: string; site?: PortfolioSite }) {
  const vh = useVH();
  const { t, closeM } = vh;
  const [d, setD] = useState(site ? (eTrabalho(site.dominio) ? '' : site.dominio) : dominio);
  const [n, setN] = useState(site?.nome ?? nome);
  const [categoria, setCategoria] = useState(site?.categoria || SERVICOS_PORTFOLIO[0]);
  const [descricao, setDescricao] = useState(site?.descricao ?? '');
  const [url, setUrl] = useState(site?.url ?? '');
  const [imagem, setImagem] = useState<File | null>(null);
  const [novas, setNovas] = useState<File[]>([]);
  const [guardadas, setGuardadas] = useState(site?.dashboards || []);
  const [aGravar, setAGravar] = useState(false);

  const carregar = async (chave: string, tipo: string, file: File) => {
    const form = new FormData();
    form.set('dominio', chave);
    form.set('tipo', tipo);
    form.set('file', file);
    const r = await fetch('/api/vhost/portfolio', { method: 'POST', body: form });
    if (r.ok) return true;
    vh.toast(((await r.json().catch(() => ({}))) as { erro?: string }).erro || 'Não foi possível carregar a imagem.');
    return false;
  };

  const retirar = async (tipo: string, i: number) => {
    const r = await fetch(`/api/vhost/portfolio?dominio=${encodeURIComponent(site!.dominio)}&tipo=${tipo}`, { method: 'DELETE' });
    if (!r.ok) return vh.toast('Não foi possível gravar no portfólio.');
    setGuardadas((x) => x.map((u, k) => (k === i ? '' : u)));
    window.dispatchEvent(new Event(MUDOU));
  };

  const gravar = async () => {
    if (!n.trim()) return vh.toast('Escreva o nome do trabalho');
    const chave = site?.dominio || d.trim().toLowerCase() || `t${Date.now().toString(36)}.trabalho.local`;
    if (eTrabalho(chave) && !imagem && !site?.imagem) return vh.toast('Sem site, escolha a imagem do trabalho');
    const livres = DASHBOARDS.filter((_, i) => !guardadas[i]);
    if (novas.length > livres.length) return vh.toast('No máximo 5 imagens da dashboard: retire alguma primeiro');
    setAGravar(true);
    let feito = await gravarPortfolio(vh, { dominio: chave, nome: n, categoria, descricao, url, mostrar: site?.mostrar ?? true }, site ? 'Portfólio actualizado' : 'Adicionado ao portfólio');
    if (feito && imagem) feito = await carregar(chave, 'imagem', imagem);
    // cada imagem nova ocupa o primeiro espaço livre
    for (const [k, file] of novas.entries()) if (feito) feito = await carregar(chave, livres[k], file);
    setAGravar(false);
    window.dispatchEvent(new Event(MUDOU));
    if (feito) closeM();
  };
  return (
    <>
      <h3>{t(site ? 'Editar trabalho' : 'Adicionar ao portfólio')}</h3>
      <div className="f">
        <label>{t('Nome do trabalho')}</label>
        <input value={n} onChange={(e) => setN(e.target.value)} placeholder="Ex.: Loja Exemplo" autoFocus />
      </div>
      <div className="f">
        <label>{t('Serviço')}</label>
        <select value={categoria} onChange={(e) => setCategoria(e.target.value)}>
          {(SERVICOS_PORTFOLIO.includes(categoria) ? SERVICOS_PORTFOLIO : [categoria, ...SERVICOS_PORTFOLIO]).map((x) => (
            <option key={x} value={x}>
              {t(x)}
            </option>
          ))}
        </select>
      </div>
      <div className="f">
        <label>{t('Domínio (deixe vazio se não for um site)')}</label>
        <input value={d} onChange={(e) => setD(e.target.value)} disabled={!!site} />
      </div>
      <div className="f">
        <label>{t('Descrição')}</label>
        <textarea value={descricao} onChange={(e) => setDescricao(e.target.value)} rows={3} placeholder="Uma frase sobre o trabalho" />
      </div>
      <div className="f">
        <label>{t('Endereço')}</label>
        <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://" />
      </div>
      <div className="f">
        <label>{t('Imagem principal (vazio: captura do site online)')}</label>
        <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => setImagem(e.target.files?.[0] || null)} />
      </div>
      <div className="f">
        <label>{t('Imagens da dashboard (até 5)')}</label>
        {guardadas.some(Boolean) && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 6 }}>
            {DASHBOARDS.map((tipo, i) =>
              guardadas[i] ? (
                <span key={tipo} style={{ position: 'relative', display: 'inline-block' }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={guardadas[i]} alt="" style={{ display: 'block', width: 96, height: 60, objectFit: 'cover', objectPosition: 'top' }} />
                  <button type="button" className="btn g sm" aria-label={t('Retirar')} title={t('Retirar')} onClick={() => retirar(tipo, i)} style={{ position: 'absolute', top: 2, right: 2, padding: '0 6px' }}>
                    <i className="fa-solid fa-xmark" />
                  </button>
                </span>
              ) : null,
            )}
          </div>
        )}
        <input type="file" multiple accept="image/png,image/jpeg,image/webp" onChange={(e) => setNovas(Array.from(e.target.files || []))} />
      </div>
      <div className="mfoot">
        <button className="btn g" onClick={closeM}>
          {t('Cancelar')}
        </button>
        <button className="btn r" onClick={gravar} disabled={aGravar}>
          <i className="fa-solid fa-floppy-disk" />
          {t('Guardar')}
        </button>
      </div>
    </>
  );
}

const MUDOU = 'vd-portfolio-mudou';

function Portfolio() {
  const vh = useVH();
  const { t, openM } = vh;
  const [sites, setSites] = useState<PortfolioSite[] | null>(null);
  const [erro, setErro] = useState('');
  const ler = useCallback(async () => {
    const r = await fetch('/api/vhost/portfolio', { cache: 'no-store' });
    const j = (await r.json().catch(() => ({}))) as { sites?: PortfolioSite[]; erro?: string };
    setSites(j.sites || []);
    setErro(r.ok ? '' : j.erro || 'Não foi possível ler o portfólio.');
  }, []);
  useEffect(() => {
    void ler();
    window.addEventListener(MUDOU, ler);
    return () => window.removeEventListener(MUDOU, ler);
  }, [ler]);
  const mostrar = async (s: PortfolioSite) => {
    const r = await fetch('/api/vhost/portfolio', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ dominio: s.dominio, mostrar: !s.mostrar }) });
    vh.toast(r.ok ? 'Portfólio actualizado' : 'Não foi possível gravar no portfólio.');
    await ler();
  };
  const apagar = (s: PortfolioSite) =>
    openM(
      <Confirmar
        titulo="Retirar do portfólio"
        texto={s.nome}
        ok="Retirar"
        onOk={async () => {
          const r = await fetch('/api/vhost/portfolio?dominio=' + encodeURIComponent(s.dominio), { method: 'DELETE' });
          vh.toast(r.ok ? 'Retirado do portfólio' : 'Não foi possível gravar no portfólio.');
          await ler();
        }}
      />,
    );
  return (
    <DataTable<PortfolioSite>
      id="portfolio"
      umaLinha
      barraFora
      empilhar={false}
      rows={sites || []}
      rowKey={(s) => s.dominio}
      search={(s) => s.nome + ' ' + s.categoria + ' ' + s.dominio}
      empty={sites ? erro || 'Ainda não há trabalhos no portfólio' : 'A carregar…'}
      porPagina={25}
      cols={[
        { k: 'n', t: 'Nome', sort: (s) => s.nome, cell: (s) => <b>{s.nome}</b> },
        { k: 's', t: 'Serviço', sort: (s) => s.categoria, cell: (s) => (s.categoria ? t(s.categoria) : '—') },
        { k: 'd', t: 'Domínio', sort: (s) => s.dominio, cell: (s) => (eTrabalho(s.dominio) ? '—' : s.dominio) },
        { k: 'e', t: 'Estado', sort: (s) => String(s.mostrar), cell: (s) => t(s.mostrar ? 'Visível' : 'Escondido') },
      ]}
      actions={(s) => (
        <>
          <button className="btn sm g fb-btn" title={t('Editar')} onClick={() => openM(<PortfolioNovo site={s} />)}>
            <i className="fa-solid fa-pen" />
            <span>{t('Editar')}</span>
          </button>
          <button className="btn sm g fb-btn" title={t(s.mostrar ? 'Esconder' : 'Mostrar')} onClick={() => mostrar(s)}>
            <i className={'fa-solid ' + (s.mostrar ? 'fa-eye-slash' : 'fa-eye')} />
            <span>{t(s.mostrar ? 'Esconder' : 'Mostrar')}</span>
          </button>
          <button className="btn sm g fb-btn" title={t('Retirar')} onClick={() => apagar(s)}>
            <i className="fa-solid fa-trash-can" />
            <span>{t('Retirar')}</span>
          </button>
        </>
      )}
      acoesNaColuna
    />
  );
}

// ---------- Menu: «Portfólio» no Admin ----------
if (!MENU.admin.some(([g]) => g === 'Portfólio')) {
  MENU.admin.push(['Portfólio', [{ id: 'portfolio', fa: 'fa-briefcase', t: 'Portfólio', c: 'c3', da: '—', f: ['Trabalhos mostrados no site', 'Sites, design e outros serviços'], hx: { s: 'app', cmd: '', n: 'Portfólio do site da VisualDesign' } }]]);
}
DESC['admin/portfolio'] = ['Os trabalhos que aparecem na página Portfólio do site', 'The work shown on the website Portfolio page'];
if (!('Portfólio' in EN)) EN['Portfólio'] = 'Portfolio';

export const portfolioPagina: ScreenFn = (vh) => ({
  title: 'Portfólio',
  actions: (
    <button className="btn r" onClick={() => vh.openM(<PortfolioNovo />)}>
      <i className="fa-solid fa-plus" />
      {vh.t('Adicionar site')}
    </button>
  ),
  body: <Portfolio />,
});
