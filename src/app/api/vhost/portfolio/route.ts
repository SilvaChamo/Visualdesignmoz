import { NextRequest, NextResponse } from 'next/server';
import { requireAdminOrReseller } from '@/lib/panel-api-auth';
import { podeGerirPortfolio } from '@/lib/portfolio-dono';
import { apagarPortfolio, guardarPortfolio, listarPortfolio, mudarMostrarPortfolio, validarPortfolio } from '@/lib/portfolio-sites';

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
  const v = validarPortfolio(await req.json().catch(() => ({})));
  if ('erro' in v) return NextResponse.json({ erro: v.erro }, { status: 400 });
  try {
    await guardarPortfolio(v.item);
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
  try {
    await apagarPortfolio(dominio.toLowerCase());
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ erro: (e as Error).message }, { status: 500 });
  }
}
