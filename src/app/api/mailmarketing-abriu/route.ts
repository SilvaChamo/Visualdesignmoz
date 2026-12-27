import { NextRequest } from 'next/server';
import { markRead } from '@/lib/mailmarketing-relatorio';

// Imagem invisível dos e-mails do Mailmarketing: pública, só marca «lido» no contacto daquele envio.
const GIF = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');

export async function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get('id') || '';
  if (/^[0-9a-f-]{36}$/i.test(id)) await markRead(id).catch((e) => console.error('[abriu]', e instanceof Error ? e.message : e));
  return new Response(new Uint8Array(GIF), { headers: { 'Content-Type': 'image/gif', 'Cache-Control': 'no-store' } });
}
