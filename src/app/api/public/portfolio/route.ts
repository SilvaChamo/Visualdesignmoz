import { NextResponse } from 'next/server';
import { listarPortfolio } from '@/lib/portfolio-sites';

export const dynamic = 'force-dynamic';

/** Sites visíveis do portfólio, para a página pública */
export async function GET() {
  try {
    return NextResponse.json({ sites: await listarPortfolio(true) }, { headers: { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300' } });
  } catch {
    return NextResponse.json({ sites: [] });
  }
}
