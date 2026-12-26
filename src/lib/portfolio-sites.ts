import { getSupabaseAdmin } from '@/lib/supabase-admin';
import sharp from 'sharp';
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

const MAX_IMAGEM = 70 * 1024;

/** WebP até 70 KB: baixa primeiro a qualidade e só depois a largura */
export async function otimizarImagem(bytes: Buffer): Promise<Buffer> {
  let saida = bytes;
  for (const [width, quality] of [[1280, 75], [1280, 60], [1280, 45], [1100, 45], [960, 40], [800, 35], [640, 30], [480, 25]]) {
    saida = await sharp(bytes, { failOn: 'none' }).rotate().resize({ width, withoutEnlargement: true }).webp({ quality }).toBuffer();
    if (saida.length <= MAX_IMAGEM) break;
  }
  return saida;
}

export async function guardarImagem(dominio: string, tipo: TipoImagem, bytes: Buffer): Promise<string> {
  const db = getSupabaseAdmin();
  if (!db) throw new Error('Base de dados não configurada.');
  await db.storage.createBucket(BALDE, { public: true }); // já existir não é erro que interesse
  const buffer = await otimizarImagem(bytes);
  const nome = `${dominio}__${tipo}`;
  const { error } = await db.storage.from(BALDE).upload(nome, buffer, { contentType: 'image/webp', upsert: true });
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
