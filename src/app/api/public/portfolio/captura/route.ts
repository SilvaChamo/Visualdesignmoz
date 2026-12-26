import { NextRequest, NextResponse } from 'next/server';
import { eTrabalho } from '@/lib/portfolio-dono';
import { guardarImagem, listarPortfolio } from '@/lib/portfolio-sites';

export const dynamic = 'force-dynamic';

const VALIDADE_MS = 12 * 60 * 60 * 1000;
const aTirar = new Map<string, Promise<string>>();

/** Fotografa o site e guarda a imagem; devolve o endereço dela ('' se o serviço não respondeu) */
function tirar(d: string, tipo: 'computador' | 'telemovel'): Promise<string> {
  const chave = d + '|' + tipo;
  let feito = aTirar.get(chave);
  if (!feito) {
    feito = (async () => {
      const medida = tipo === 'telemovel' ? 'viewportWidth/390/width/390/crop/844' : 'width/1280/crop/800';
      // da primeira vez o serviço pode devolver ainda uma imagem de espera: tenta-se três vezes
      for (let i = 0; i < 3; i++) {
        if (i) await new Promise((ok) => setTimeout(ok, 5000));
        // o domínio já passou a validação ao ser gravado: não há como apontar a outro sítio
        const r = await fetch(`https://image.thum.io/get/maxAge/12/${medida}/noanimate/https://${d}`, { signal: AbortSignal.timeout(40_000) });
        const mime = r.headers.get('content-type') || '';
        const bytes = Buffer.from(await r.arrayBuffer());
        if (r.ok && /^image\/(png|jpe?g)/.test(mime) && bytes.length >= 5000) return guardarImagem(d, tipo, bytes, mime.split(';')[0]);
      }
      return '';
    })().finally(() => aTirar.delete(chave));
    aTirar.set(chave, feito);
  }
  return feito;
}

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
    if (feita) {
      // com mais de 12 horas tira-se outra por trás; entretanto mostra-se a que há
      if (Date.now() - Number(new URL(feita).searchParams.get('v')) > VALIDADE_MS) tirar(d, tipo).catch(() => {});
      return NextResponse.redirect(feita);
    }
    const nova = await tirar(d, tipo);
    return nova ? NextResponse.redirect(nova) : new NextResponse(null, { status: 502 });
  } catch {
    return new NextResponse(null, { status: 502 });
  }
}
