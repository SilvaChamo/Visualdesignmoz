import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { compressImageToMaxSize } from '@/lib/image-compress';
import { DASHBOARDS, eTrabalho } from '@/lib/portfolio-dono';

export type PortfolioSite = {
  dominio: string;
  nome: string;
  categoria: string;
  descricao: string;
  url: string;
  mostrar: boolean;
  /** imagens guardadas no armazenamento (não são colunas da tabela) */
  imagem?: string;
  /** um endereço por espaço (vazio = sem imagem) */
  dashboards?: string[];
  capturaComputador?: string;
  capturaTelemovel?: string;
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
      url: url || (eTrabalho(dominio) ? '' : `https://${dominio}`),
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
  const imagens = await listarImagens();
  return ((data || []) as PortfolioSite[]).map((s) => ({
    ...s,
    imagem: imagens.get(s.dominio + '__imagem'),
    dashboards: DASHBOARDS.map((d) => imagens.get(`${s.dominio}__${d}`) || ''),
    capturaComputador: imagens.get(s.dominio + '__computador'),
    capturaTelemovel: imagens.get(s.dominio + '__telemovel'),
  }));
}

const BALDE = 'portfolio';
export type TipoImagem = 'imagem' | (typeof DASHBOARDS)[number] | 'computador' | 'telemovel';

export async function removerImagem(dominio: string, tipo: TipoImagem): Promise<void> {
  const { error } = (await getSupabaseAdmin()?.storage.from(BALDE).remove([`${dominio}__${tipo}`])) || { error: null };
  if (error) throw new Error(error.message);
}

/** nome do ficheiro → endereço público (com a data, para uma imagem trocada aparecer logo) */
async function listarImagens(): Promise<Map<string, string>> {
  const balde = getSupabaseAdmin()?.storage.from(BALDE);
  const { data } = (await balde?.list('', { limit: 1000 })) || { data: null };
  return new Map((data || []).map((f) => [f.name, `${balde!.getPublicUrl(f.name).data.publicUrl}?v=${Date.parse(f.updated_at || '') || 0}`]));
}

export async function guardarImagem(dominio: string, tipo: TipoImagem, bytes: Buffer, mime: string): Promise<string> {
  const db = getSupabaseAdmin();
  if (!db) throw new Error('Base de dados não configurada.');
  await db.storage.createBucket(BALDE, { public: true }); // já existir não é erro que interesse
  const { buffer, contentType } = await compressImageToMaxSize(bytes, mime, 300 * 1024);
  const nome = `${dominio}__${tipo}`;
  const { error } = await db.storage.from(BALDE).upload(nome, buffer, { contentType, upsert: true });
  if (error) throw new Error(error.message);
  return db.storage.from(BALDE).getPublicUrl(nome).data.publicUrl;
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
  await db.storage.from(BALDE).remove(['imagem', ...DASHBOARDS, 'computador', 'telemovel'].map((t) => `${dominio}__${t}`));
}
