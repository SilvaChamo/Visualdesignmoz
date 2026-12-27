import { NextRequest, NextResponse } from 'next/server';
import { domainAllowed, normalizeDomain, requireMailSession } from '@/lib/mailmarketing-acesso';
import { clientContacts } from '@/lib/mailmarketing-contactos';
import { checkMailbox, mark, report } from '@/lib/mailmarketing-relatorio';
import { sendReply } from '@/lib/fila-de-envio-servidor';

const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });

async function access(value: string | null | undefined) {
  const auth = await requireMailSession();
  if ('error' in auth) return auth;
  const domain = normalizeDomain(value);
  if (!domain || !domainAllowed(auth.session, domain)) return { error: fail('Domínio fora do seu acesso.', 403) };
  return { domain };
}

export async function GET(req: NextRequest) {
  const ok = await access(req.nextUrl.searchParams.get('domain'));
  if ('error' in ok) return ok.error;
  try {
    return NextResponse.json({ linhas: await report(ok.domain) });
  } catch (e) {
    console.error('[mailmarketing-contactos]', e instanceof Error ? e.message : e);
    return fail('Não foi possível ler o relatório.', 500);
  }
}

/** `verificar` uma caixa, ou `responder` a quem escreveu; só contactos do próprio domínio. */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const ok = await access(body.domain);
  if ('error' in ok) return ok.error;
  const email = String(body.email || '').toLowerCase();
  try {
    const contacts = (await clientContacts(ok.domain)).filter((c) => c.email.toLowerCase() === email);
    if (!contacts.length) return fail('Contacto desconhecido.', 404);
    if (body.action === 'verificar') {
      const existe = await checkMailbox(email);
      await mark(contacts, { existe });
      return NextResponse.json({ existe });
    }
    const text = String(body.text || '').trim().slice(0, 5000);
    if (body.action === 'responder' && text) {
      // a caixa que responde é a que recebeu, lida no servidor
      const reply = (await report(ok.domain))[email]?.resposta;
      if (!reply) return fail('Não há resposta deste contacto.', 404);
      await sendReply(reply.caixa, email, `Re: ${reply.assunto.replace(/^(re:\s*)+/i, '')}`, text, reply.id);
      return NextResponse.json({ ok: true });
    }
    return fail('Pedido inválido.');
  } catch (e) {
    console.error('[mailmarketing-contactos]', e instanceof Error ? e.message : e);
    return fail('Não foi possível concluir.', 500);
  }
}
