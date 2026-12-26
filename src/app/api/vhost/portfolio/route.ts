import { NextRequest, NextResponse } from 'next/server';
import { requireAdminOrReseller } from '@/lib/panel-api-auth';
import { DASHBOARDS, podeGerirPortfolio } from '@/lib/portfolio-dono';
import { apagarPortfolio, guardarImagem, guardarPortfolio, listarPortfolio, mudarMostrarPortfolio, removerImagem, validarPortfolio, type TipoImagem } from '@/lib/portfolio-sites';

export const dynamic = 'force-dynamic';

/** /api/vhost/portfolio — sites do portfólio, geridos só pelo administrador do painel */
async function soAdmin() {
  const auth = await requireAdminOrReseller();
  if ('error' in auth) return { erro: auth.error };
  if (auth.user.role !== 'admin' || !podeGerirPortfolio(auth.user.email)) return { erro: NextResponse.json({ erro: 'Só o Silva gere o portfólio.' }, { status: 403 }) };
  return { ok: true as const };
}

export async function GET() {
  const a = await soAdmin();
  if (!('ok' in a)) return a.erro;
  try {
    return NextResponse.json({ sites: await listarPortfolio(false) });
  } catch (e) {
    return NextResponse.json({ erro: (e as Error).message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const a = await soAdmin();
  if (!('ok' in a)) return a.erro;
  if (req.headers.get('content-type')?.startsWith('multipart/form-data')) return carregarImagem(req);
  const v = validarPortfolio(await req.json().catch(() => ({})));
  if ('erro' in v) return NextResponse.json({ erro: v.erro }, { status: 400 });
  try {
    await guardarPortfolio(v.item);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ erro: (e as Error).message }, { status: 500 });
  }
}

const TIPOS: string[] = ['imagem', ...DASHBOARDS];

/** Imagem principal ou da dashboard de um trabalho */
async function carregarImagem(req: NextRequest) {
  const form = await req.formData();
  const file = form.get('file');
  const tipo = String(form.get('tipo')) as TipoImagem;
  const v = validarPortfolio({ dominio: form.get('dominio'), nome: '-' });
  if ('erro' in v || !(file instanceof File) || !TIPOS.includes(tipo)) return NextResponse.json({ erro: 'Dados em falta.' }, { status: 400 });
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 10 * 1024 * 1024) return NextResponse.json({ erro: 'A imagem tem de ser JPG, PNG ou WebP, até 10 MB.' }, { status: 400 });
  try {
    await guardarImagem(v.item.dominio, tipo, Buffer.from(await file.arrayBuffer()), file.type);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ erro: (e as Error).message }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  const a = await soAdmin();
  if (!('ok' in a)) return a.erro;
  const corpo = (await req.json().catch(() => ({}))) as { dominio?: string; mostrar?: unknown };
  if (typeof corpo.dominio !== 'string' || typeof corpo.mostrar !== 'boolean') return NextResponse.json({ erro: 'Dados em falta.' }, { status: 400 });
  try {
    await mudarMostrarPortfolio(corpo.dominio.toLowerCase(), corpo.mostrar);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ erro: (e as Error).message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const a = await soAdmin();
  if (!('ok' in a)) return a.erro;
  const dominio = req.nextUrl.searchParams.get('dominio') || '';
  if (!dominio) return NextResponse.json({ erro: 'Dados em falta.' }, { status: 400 });
  const tipo = req.nextUrl.searchParams.get('tipo');
  if (tipo && !TIPOS.includes(tipo)) return NextResponse.json({ erro: 'Dados em falta.' }, { status: 400 });
  try {
    // com «tipo», retira-se só essa imagem
    if (tipo) await removerImagem(dominio.toLowerCase(), tipo as TipoImagem);
    else await apagarPortfolio(dominio.toLowerCase());
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ erro: (e as Error).message }, { status: 500 });
  }
}
