'use client';

// Portfólio público (/portfolio): sites adicionados pelo item «Adicionar ao portfólio» do menu «⋯» de cada domínio
// e subdomínio. Só aparece para o Silva. Dados em /api/vhost/portfolio.
import { useState } from 'react';
import type { VH } from '../context';
import { useVH } from '../context';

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

/** Janela «Adicionar ao portfólio», aberta a partir do menu «⋯» de um domínio ou subdomínio */
export function PortfolioNovo({ dominio = '', nome = '' }: { dominio?: string; nome?: string }) {
  const vh = useVH();
  const { t, closeM } = vh;
  const [d, setD] = useState(dominio);
  const [n, setN] = useState(nome);
  const [categoria, setCategoria] = useState('');
  const [descricao, setDescricao] = useState('');
  const [url, setUrl] = useState('');
  const gravar = async () => {
    const dom = d.trim().toLowerCase();
    if (!dom) return vh.toast('Escreva o domínio');
    if (!n.trim()) return vh.toast('Escreva o nome do site');
    const feito = await gravarPortfolio(vh, { dominio: dom, nome: n, categoria, descricao, url, mostrar: true }, 'Adicionado ao portfólio');
    if (feito) closeM();
  };
  return (
    <>
      <h3>{t('Adicionar ao portfólio')}</h3>
      <div className="f">
        <label>{t('Domínio')}</label>
        <input value={d} onChange={(e) => setD(e.target.value)} />
      </div>
      <div className="f">
        <label>{t('Nome do site')}</label>
        <input value={n} onChange={(e) => setN(e.target.value)} placeholder="Ex.: Loja Exemplo" autoFocus />
      </div>
      <div className="f">
        <label>{t('Categoria')}</label>
        <input value={categoria} onChange={(e) => setCategoria(e.target.value)} placeholder="Ex.: Web Design / E-commerce" />
      </div>
      <div className="f">
        <label>{t('Descrição')}</label>
        <textarea value={descricao} onChange={(e) => setDescricao(e.target.value)} rows={3} placeholder="Uma frase sobre o projecto" />
      </div>
      <div className="f">
        <label>{t('Endereço')}</label>
        <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://" />
      </div>
      <div className="mfoot">
        <button className="btn g" onClick={closeM}>
          {t('Cancelar')}
        </button>
        <button className="btn r" onClick={gravar}>
          <i className="fa-solid fa-plus" />
          {t('Guardar')}
        </button>
      </div>
    </>
  );
}
