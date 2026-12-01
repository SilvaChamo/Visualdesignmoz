// Contactos de um domínio, lidos no servidor (listas grandes: sem o corte de 1000 linhas da base de dados).
import { createClient } from '@supabase/supabase-js';
import { allRows } from '@/lib/fila-de-envio-servidor';

const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL || '', process.env.SUPABASE_SERVICE_ROLE_KEY || '');

export type Contact = {
  id: string;
  email: string;
  full_name: string | null;
  metadata: { panel?: string; domain?: string; list?: string; lists?: string[] } | null;
  created_at: string;
  updated_at: string;
};

/** Contactos dos clientes; sem domínio, todos (só o administrador pede assim). */
export function clientContacts(domain?: string): Promise<Contact[]> {
  return allRows<Contact>((from, to) => {
    let query = db
      .from('newsletter_subscribers')
      .select('id, email, full_name, metadata, created_at, updated_at')
      .eq('metadata->>panel', 'client')
      .order('created_at', { ascending: false })
      .order('id')
      .range(from, to);
    if (domain) query = query.eq('metadata->>domain', domain);
    return query;
  });
}

export function contactLists(contact: Contact): string[] {
  const lists = contact.metadata?.lists;
  if (Array.isArray(lists) && lists.length) return lists;
  return contact.metadata?.list ? [contact.metadata.list] : ['Contactos'];
}
