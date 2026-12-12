import { NextResponse } from 'next/server'
import { requireAdminOrReseller } from '@/lib/panel-api-auth'
import { podeEditarCotacao, UUID_LOTE } from '@/lib/cotacao-acesso'
import { getSupabaseAdmin } from '@/lib/supabase-admin'

// Número da cotação da calculadora, escrito pelo sistema: série sequencial por ano («COT 2026/0001»), no modelo da factura (função assign_cotacao_number).
// Pedir outra vez a mesma chave devolve o mesmo número. A chave é o batch_id da encomenda do site ou um identificador de cotação livre.
const CHAVE = /^[0-9a-zA-Z-]{8,64}$/

// o número que a próxima cotação vai levar, só para mostrar na folha: não o reserva nem o gasta
export async function GET() {
  const auth = await requireAdminOrReseller()
  if ('error' in auth) return auth.error
  if (auth.user.role !== 'admin') return NextResponse.json({ success: false, error: 'Acção restrita a administradores.' }, { status: 403 })
  const supabase = getSupabaseAdmin()
  if (!supabase) return NextResponse.json({ success: false, error: 'Supabase Service Role não configurado.' }, { status: 503 })
  const ano = new Date().getUTCFullYear()
  const { data, error } = await supabase.from('cotacao_counters').select('last_sequence').eq('year', ano).maybeSingle()
  if (error) return NextResponse.json({ success: false, error: 'Não foi possível ler o número.' }, { status: 500 })
  return NextResponse.json({ success: true, numero: `COT ${ano}/${String((data?.last_sequence ?? 0) + 1).padStart(4, '0')}` })
}

export async function POST(req: Request) {
  const corpo = (await req.json().catch(() => null)) as { chave?: unknown } | null
  const chave = typeof corpo?.chave === 'string' ? corpo.chave : ''
  if (!CHAVE.test(chave)) return NextResponse.json({ success: false, error: 'Cotação inválida.' }, { status: 400 })
  // encomenda do site: também o dono a pode pedir (painel do cliente); a cotação livre é só do administrador
  if (UUID_LOTE.test(chave)) {
    const acesso = await podeEditarCotacao(chave)
    if ('erro' in acesso) return acesso.erro
  } else {
    const auth = await requireAdminOrReseller()
    if ('error' in auth) return auth.error
    if (auth.user.role !== 'admin') return NextResponse.json({ success: false, error: 'Acção restrita a administradores.' }, { status: 403 })
  }
  const supabase = getSupabaseAdmin()
  if (!supabase) return NextResponse.json({ success: false, error: 'Supabase Service Role não configurado.' }, { status: 503 })
  const { data, error } = await supabase.rpc('assign_cotacao_number', { p_chave: chave })
  if (error || typeof data !== 'string') return NextResponse.json({ success: false, error: 'Não foi possível atribuir o número.' }, { status: 500 })
  return NextResponse.json({ success: true, numero: data })
}
