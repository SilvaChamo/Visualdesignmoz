import { NextRequest, NextResponse } from 'next/server';
import { eTrabalho } from '@/lib/portfolio-dono';
import { guardarImagem, listarPortfolio } from '@/lib/portfolio-sites';

export const dynamic = 'force-dynamic';

/**
 * GET /api/public/portfolio/captura?d=<domínio>&t=computador|telemovel — tira a imagem do site que está online (o mesmo
 * serviço das miniaturas do painel), guarda-a e encaminha para ela. Só para sites visíveis no portfólio.
 */
export async function GET(req: NextRequest) {
  const d = req.nextUrl.searchParams.get('d') || '';
  const tipo = req.nextUrl.searchParams.get('t') === 'telemovel' ? 'telemovel' : 'computador';
  try {
    const site = (await listarPortfolio(true)).find((s) => s.dominio === d);
    if (!site || eTrabalho(d)) return new NextResponse(null, { status: 404 });
    const feita = tipo === 'telemovel' ? site.capturaTelemovel : site.capturaComputador;
    if (feita) return NextResponse.redirect(feita);
    const medida = tipo === 'telemovel' ? 'viewportWidth/390/width/390/crop/844' : 'width/1280/crop/800';
    // o domínio já passou a validação ao ser gravado: não há como apontar a outro sítio
    // da primeira vez o serviço pode devolver ainda uma imagem de espera: tenta-se três vezes
    for (let i = 0; i < 3; i++) {
      if (i) await new Promise((ok) => setTimeout(ok, 5000));
      const r = await fetch(`https://image.thum.io/get/${medida}/noanimate/https://${d}`, { signal: AbortSignal.timeout(40_000) });
      const mime = r.headers.get('content-type') || '';
      const bytes = Buffer.from(await r.arrayBuffer());
      if (r.ok && /^image\/(png|jpe?g)/.test(mime) && bytes.length >= 5000) return NextResponse.redirect(await guardarImagem(d, tipo, bytes, mime.split(';')[0]));
    }
    return new NextResponse(null, { status: 502 });
  } catch {
    return new NextResponse(null, { status: 502 });
  }
}
