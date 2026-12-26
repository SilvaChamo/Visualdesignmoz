import { getSupabaseAdmin } from '@/lib/supabase-admin';

export type PortfolioSite = {
  dominio: string;
  nome: string;
  categoria: string;
  descricao: string;
  url: string;
  mostrar: boolean;
};

const CAMPOS = 'dominio, nome, categoria, descricao, url, mostrar';
const DOM = /^(?=.{3,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/;

function limpo(v: unknown, max: number): string {
  return typeof v === 'string' ? v.trim().slice(0, max) : '';
}

/** Valida e normaliza um site do portfólio; devolve erro em texto ou o registo pronto a gravar */
export function validarPortfolio(corpo: Record<string, unknown>): { erro: string } | { item: PortfolioSite } {
  const dominio = limpo(corpo.dominio, 253).toLowerCase();
  if (!DOM.test(dominio)) return { erro: 'Domínio inválido.' };
  const nome = limpo(corpo.nome, 80);
  if (!nome) return { erro: 'Escreva o nome do site.' };
  const url = limpo(corpo.url, 300);
  if (url && !/^https?:\/\//.test(url)) return { erro: 'O endereço tem de começar por https://' };
  return {
    item: {
      dominio,
      nome,
      categoria: limpo(corpo.categoria, 80),
      descricao: limpo(corpo.descricao, 300),
      url: url || `https://${dominio}`,
      mostrar: corpo.mostrar !== false,
    },
  };
}

export async function listarPortfolio(soVisiveis: boolean): Promise<PortfolioSite[]> {
  const db = getSupabaseAdmin();
  if (!db) return [];
  let q = db.from('portfolio_sites').select(CAMPOS).order('nome', { ascending: true });
  if (soVisiveis) q = q.eq('mostrar', true);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return (data || []) as PortfolioSite[];
}

export async function guardarPortfolio(item: PortfolioSite): Promise<void> {
  const db = getSupabaseAdmin();
  if (!db) throw new Error('Base de dados não configurada.');
  const { error } = await db.from('portfolio_sites').upsert({ ...item, atualizado_em: new Date().toISOString() }, { onConflict: 'dominio' });
  if (error) throw new Error(error.message);
}

export async function mudarMostrarPortfolio(dominio: string, mostrar: boolean): Promise<void> {
  const db = getSupabaseAdmin();
  if (!db) throw new Error('Base de dados não configurada.');
  const { error } = await db.from('portfolio_sites').update({ mostrar, atualizado_em: new Date().toISOString() }).eq('dominio', dominio);
  if (error) throw new Error(error.message);
}

export async function apagarPortfolio(dominio: string): Promise<void> {
  const db = getSupabaseAdmin();
  if (!db) throw new Error('Base de dados não configurada.');
  const { error } = await db.from('portfolio_sites').delete().eq('dominio', dominio);
  if (error) throw new Error(error.message);
}
