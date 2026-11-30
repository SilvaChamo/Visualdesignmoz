// Anular a subscrição (ligação e «um clique» de cada campanha, RFC 8058). Pública: o identificador é aleatório e só quem
// recebeu o e-mail o tem. O GET só pergunta (os antivírus abrem as ligações); o POST anula.
import { NextRequest } from 'next/server';
import { queueRowExists, unsubscribeRow } from '@/lib/fila-de-envio-servidor';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const TEXTS = {
  pt: {
    title: 'Anular a subscrição',
    ask: 'Quer deixar de receber estes e-mails?',
    button: 'Anular a subscrição',
    done: 'Subscrição anulada. Não voltará a receber estes e-mails.',
    unknown: 'Esta ligação já não é válida.',
    error: 'Não foi possível anular agora. Tente de novo daqui a pouco.',
  },
  en: {
    title: 'Unsubscribe',
    ask: 'Do you want to stop receiving these e-mails?',
    button: 'Unsubscribe',
    done: 'You have been unsubscribed. You will not receive these e-mails again.',
    unknown: 'This link is no longer valid.',
    error: 'We could not unsubscribe you right now. Please try again shortly.',
  },
};

type Key = 'ask' | 'done' | 'unknown' | 'error';

function page(req: NextRequest, key: Key, status = 200) {
  const lang = req.cookies.get('vd-lang')?.value === 'en' ? 'en' : 'pt';
  const t = TEXTS[lang];
  const form = key === 'ask'
    ? `<form method="post"><button type="submit" style="font:inherit;font-weight:700;color:#fff;background:#000;border:0;border-radius:6px;padding:10px 18px;white-space:nowrap;cursor:pointer">${t.button}</button></form>`
    : '';
  return new Response(
    `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${t.title}</title></head><body style="margin:0;font-family:Arial,sans-serif;font-size:14px;color:#18181b;background:#fff"><main style="max-width:420px;margin:15vh auto;padding:0 20px;text-align:center"><h1 style="font-size:20px">${t.title}</h1><p>${t[key]}</p>${form}</main></body></html>`,
    { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } },
  );
}

async function answer(req: NextRequest, action: (id: string) => Promise<boolean>, ok: Key) {
  const id = req.nextUrl.searchParams.get('id') || '';
  if (!UUID.test(id)) return page(req, 'unknown', 404);
  try {
    return (await action(id)) ? page(req, ok) : page(req, 'unknown', 404);
  } catch (error) {
    console.error('[anular-subscricao]', error instanceof Error ? error.message : error);
    return page(req, 'error', 500);
  }
}

export const GET = (req: NextRequest) => answer(req, queueRowExists, 'ask');
export const POST = (req: NextRequest) => answer(req, unsubscribeRow, 'done');
