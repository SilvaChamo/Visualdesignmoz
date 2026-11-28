import { NextResponse } from 'next/server'
import { podeEditarCotacao, UUID_LOTE } from '@/lib/cotacao-acesso'
import { getSupabaseAdmin } from '@/lib/supabase-admin'
import { produtoPorSku } from '@/lib/catalogo-brindes'

// A quantidade (e o produto) que se edita na cotação passam às linhas da encomenda, para o painel do administrador, o do cliente, o cartão e os pagamentos mostrarem o mesmo.
// O valor por unidade nunca vem do navegador: com a quantidade nova a linha mantém o valor por unidade que a equipa definiu e o total refaz-se; com um produto novo o valor por unidade acompanha o
// preço do produto novo (mais barato ou mais caro). O cliente manda na sua encomenda sem depender de aprovação da equipa, que só recebe a actualização. Uma linha ainda sem valor continua por consulta.
const REF = / — ref\. (\S+)(?: \([^)]*\))?(?: — (.*))?$/
const EDITAVEIS = ['pending', 'payment_selected', 'rejected']

export async function POST(req: Request) {
  const corpo = (await req.json().catch(() => null)) as { batchId?: string; linhas?: { id?: string; quantidade?: number; sku?: string }[] } | null
  const batchId = corpo?.batchId ?? ''
  if (!UUID_LOTE.test(batchId) || !Array.isArray(corpo?.linhas) || corpo.linhas.length > 60) return NextResponse.json({ success: false, error: 'Pedido inválido.' }, { status: 400 })
  const a = await podeEditarCotacao(batchId)
  if ('erro' in a) return a.erro
  const supabase = getSupabaseAdmin()
  if (!supabase) return NextResponse.json({ success: false, error: 'Serviço indisponível.' }, { status: 503 })
  const { data: linhas, error } = await supabase.from('quotation_requests').select('id, produto, quantidade, preco_unitario_mt, sob_consulta, sob_consulta_original, status').eq('batch_id', batchId)
  if (error || !linhas?.length) return NextResponse.json({ success: false, error: 'Encomenda não encontrada.' }, { status: 404 })
  // o dono só altera enquanto a equipa ainda não aprovou; depois só o administrador
  if (!a.admin && linhas.some((l) => !EDITAVEIS.includes(l.status))) return NextResponse.json({ success: false, error: 'Esta encomenda já foi aprovada: peça a alteração à equipa.' }, { status: 409 })
  const resultado: { id: string; quantidade: number; preco: number; produto: string }[] = []
  for (const pedido of corpo.linhas) {
    const atual = linhas.find((l) => l.id === pedido.id)
    const quantidade = Math.round(Number(pedido.quantidade))
    if (!atual || !Number.isFinite(quantidade) || quantidade <= 0 || quantidade > 99999) continue
    let produto: string = atual.produto
    let razao = 1
    const sku = REF.exec(atual.produto)?.[1]
    if (pedido.sku && pedido.sku !== sku) {
      // só se troca o produto das linhas cujo valor vem da calculadora; as outras têm o valor do produto que lá está
      if (!atual.sob_consulta_original) continue
      const novo = produtoPorSku(pedido.sku.slice(0, 80))
      if (novo) {
        produto = `${novo.nome} — ref. ${pedido.sku}${REF.exec(atual.produto)?.[2] ? ` — ${REF.exec(atual.produto)![2]}` : ''}`.slice(0, 255)
        // o valor por unidade acompanha o produto novo, na proporção dos preços do fornecedor (o valor do site e o da calculadora seguem esse preço); sem os dois preços, a linha fica por consulta
        // shortcut: não refaz os custos da remessa (impressão fixa, etc.); a equipa corrige na folha e «Gravar» leva o valor ao cliente
        const antigo = sku ? produtoPorSku(sku) : null
        razao = antigo && antigo.precoZar > 0 && novo.precoZar > 0 ? novo.precoZar / antigo.precoZar : 0
      }
    }
    // a mesma quantidade e o mesmo produto (ao gravar a folha sem mexer nas linhas): não há nada a actualizar
    if (quantidade === Number(atual.quantidade) && produto === atual.produto) continue
    const preco = !atual.sob_consulta ? Math.round(Number(atual.preco_unitario_mt) * razao * 100) / 100 : 0
    const comValor = preco > 0
    if (!atual.sob_consulta_original && !comValor) continue
    const { error: e } = await supabase.from('quotation_requests').update({ produto, quantidade, preco_unitario_mt: preco, total_mt: Math.round(preco * quantidade * 100) / 100, sob_consulta: !comValor, updated_at: new Date().toISOString() }).eq('id', atual.id)
    if (!e) resultado.push({ id: atual.id, quantidade, preco, produto })
  }
  return NextResponse.json({ success: true, linhas: resultado })
}
