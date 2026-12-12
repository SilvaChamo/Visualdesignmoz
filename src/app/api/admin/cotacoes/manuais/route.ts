import { NextResponse } from 'next/server'
import { requireAdminOrReseller } from '@/lib/panel-api-auth'
import { getSupabaseAdmin } from '@/lib/supabase-admin'

// Cotações escritas à mão (Admin › Contabilidade › Cotação). Guardam-se em calculadora_estado, uma linha por cotação, com a chave «cotacao:<uuid>»
// (a que a tabela já aceita) e a marca `manual`, que as separa das folhas das encomendas do site. Só administradores.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
// shortcut: as imagens escolhidas vão dentro da própria cotação; se a lista ficar pesada, passá-las para o armazenamento
const MAX_BYTES = 1_500_000

async function preparar() {
  const auth = await requireAdminOrReseller()
  if ('error' in auth) return { erro: auth.error }
  if (auth.user.role !== 'admin') return { erro: NextResponse.json({ success: false, error: 'Acção restrita a administradores.' }, { status: 403 }) }
  const supabase = getSupabaseAdmin()
  if (!supabase) return { erro: NextResponse.json({ success: false, error: 'Supabase Service Role não configurado.' }, { status: 503 }) }
  return { supabase, quem: auth.user.email ?? auth.user.id }
}
const falhou = (error: string, status = 500) => NextResponse.json({ success: false, error }, { status })

export async function GET() {
  const p = await preparar()
  if ('erro' in p) return p.erro
  const { data, error } = await p.supabase.from('calculadora_estado').select('chave, estado').like('chave', 'cotacao:%').eq('estado->>manual', 'true')
  if (error) return falhou(error.message)
  return NextResponse.json({ success: true, cotacoes: (data ?? []).map((l) => ({ ...(l.estado as object), id: (l.chave as string).slice('cotacao:'.length) })) })
}

export async function PUT(req: Request) {
  const p = await preparar()
  if ('erro' in p) return p.erro
  const corpo = (await req.json().catch(() => null)) as { id?: string; cotacao?: object } | null
  if (!corpo?.id || !UUID.test(corpo.id) || !corpo.cotacao || typeof corpo.cotacao !== 'object' || JSON.stringify(corpo.cotacao).length > MAX_BYTES) return falhou('Cotação inválida.', 400)
  const { error } = await p.supabase.from('calculadora_estado').upsert({ chave: `cotacao:${corpo.id}`, estado: { ...corpo.cotacao, manual: true }, updated_at: new Date().toISOString(), updated_by: p.quem })
  if (error) return falhou(`Não foi possível guardar: ${error.message}`)
  return NextResponse.json({ success: true })
}

export async function DELETE(req: Request) {
  const p = await preparar()
  if ('erro' in p) return p.erro
  const corpo = (await req.json().catch(() => null)) as { id?: string } | null
  if (!corpo?.id || !UUID.test(corpo.id)) return falhou('Cotação inválida.', 400)
  // só apaga cotações manuais: nunca a folha de uma encomenda do site
  const { error } = await p.supabase.from('calculadora_estado').delete().eq('chave', `cotacao:${corpo.id}`).eq('estado->>manual', 'true')
  if (error) return falhou(error.message)
  return NextResponse.json({ success: true })
}
