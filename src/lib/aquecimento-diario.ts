// Envio das 18:00 (Silva, 01/12/2026): completa o lote do dia, enquanto dura o aquecimento, com quem está na lista
// «Aquecimento» do domínio da casa. As regras de quem pode receber estão em fila-de-envio.ts; lista vazia = nada sai.
import { existsSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { WARMUP_DONE_DAY, warmupSeeds } from '@/lib/fila-de-envio';
import { allRows, enqueueCampaign, queueStatus, startOfToday, suppressedEmails } from '@/lib/fila-de-envio-servidor';
import { clientContacts, contactLists } from '@/lib/mailmarketing-contactos';

const DOMAIN = 'visualdesignmoz.com';
const SENDER = `mailmarketing@${DOMAIN}`;
const LIST = 'Aquecimento';

export async function topUpWarmup() {
  if (!existsSync('/etc/exim4/domains')) return { ran: false as const, reason: 'A fila só corre no site online.' };
  const status = await queueStatus();
  if (status.warmupDay >= WARMUP_DONE_DAY) return { ran: false as const, reason: 'O aquecimento já acabou.' };

  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL || '', process.env.SUPABASE_SERVICE_ROLE_KEY || '');
  // quem já recebeu hoje ou ainda está à espera não leva segunda mensagem; o que está à espera conta para o lote
  const busy = await allRows<{ email: string; route: string; status: string }>((from, to) =>
    db.from('email_queue').select('email, route, status').or(`sent_at.gte."${startOfToday()}",status.in.(pending,sending)`).order('id').range(from, to));
  const waiting = busy.filter((r) => r.route === 'server' && r.status === 'pending').length;

  const contacts = (await clientContacts(DOMAIN)).filter((c) => contactLists(c).includes(LIST));
  const blocked = await suppressedEmails(DOMAIN);
  const seeds = warmupSeeds(contacts.map((c) => c.email).filter((e) => !blocked.has(e.toLowerCase())), {
    room: status.remainingToday - waiting,
    skip: new Set(busy.map((r) => r.email)),
    isLocal: (domain) => existsSync(`/etc/exim4/domains/${domain}`),
  });
  if (!seeds.length) return { ran: true as const, queued: 0 };

  const day = new Intl.DateTimeFormat('pt-PT', { timeZone: 'Africa/Maputo' }).format(new Date());
  const campaign = await enqueueCampaign({
    subject: `VisualDesign: verificação de entrega de ${day}`,
    content: `<p>Olá,</p><p>Esta é a mensagem diária com que verificamos a entrega do correio de ${DOMAIN}, enviada a quem aceitou recebê-la (${day}).</p><p>Se a encontrou no spam, marque «Não é spam». Uma resposta curta também ajuda.</p><p>VisualDesign</p>`,
    recipients: seeds,
    senderEmail: SENDER,
    senderName: 'VisualDesign',
    ownerEmail: SENDER,
  });
  return { ran: true as const, queued: campaign.queued };
}
