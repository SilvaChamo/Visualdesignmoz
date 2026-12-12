'use client'

// Cotação ao cliente, no fim das tabelas da calculadora de custo de importação. Usa o preço de venda de cada produto
// (o custo por unidade já com a margem bruta pretendida) e monta o documento igual às cotações da VisualDesign
// (cabeçalho, caixa do cliente, tabela, total a pagar, aprovação do cliente e rodapé). Os campos do cliente, do prazo e
// do pagamento escrevem-se aqui; «Imprimir ou guardar em PDF» (por cima da folha) imprime só o documento, sem janela nova.

import { useContext, useEffect, useRef, useState } from 'react'
import { Mail, MessageCircle, Plus, Printer, Trash2 } from 'lucide-react'
import { VHContext } from '../context'
import { pdfDaFolha } from './cotacao-pdf'
import { gravarEstado, lerEstadoSeguro } from './estado-calculadora'
import { Miniatura, SeletorSemelhantes, useFotosProdutos } from './fotos-produtos'
import { numeroCurto, totaisDaEncomenda, valor2 } from '@/lib/cotacao-totais'
import { CabecalhoTabela, FolhaDocumento, LinhaTabela, MeiosDePagamento, TotaisDocumento, imprimirFolha } from '@/components/documents/VisualDesignDocument'
import { ENCOMENDA_ADIANTAMENTO_RATE, encomendaPaymentSplit } from '@/lib/encomenda-checkout'

export interface ItemCotacao {
  id: number
  nome: string
  unidades: number
  /** preço de venda por unidade, sem IVA (o custo por unidade com a margem bruta) */
  preco: number
  /** linha da encomenda do cliente (quotation_requests) a que esta linha corresponde: é por ela, e não pelo nome, que se autoriza o valor */
  linhaId?: string
  /** painel do cliente: referência do brinde, para refazer o valor por unidade quando a quantidade muda */
  sku?: string
}

// as peças de interface são as da calculadora (copiadas, para não haver importações a andar em círculo)
const CAMPO =
  'w-full rounded-[5px] border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 tabular-nums shadow-sm outline-none transition focus:border-red-500 focus:ring-2 focus:ring-red-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100'
const ROTULO = 'mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-400'
const CARTAO = 'rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 @xl:p-6'
const TITULO = 'text-lg font-bold text-slate-900 dark:text-slate-100'
const NOTA = 'text-xs leading-relaxed text-slate-500 dark:text-slate-400'

const ID_DOCUMENTO = 'cci-cotacao-documento'
// o que a cotação diz por omissão (prazo e pagamento); o campo pode mudar-se, e um campo vazio volta a isto
const PRAZO_PADRAO = '15 dias depois da adjudicação da factura'
const PAGAMENTO_PADRAO = `${Math.round(ENCOMENDA_ADIANTAMENTO_RATE * 100)}% do valor da encomenda`

// a folha da cotação como página solta: os campos passam a texto e os controlos de edição saem
function copiaLimpa(doc: HTMLElement): HTMLElement {
  const copia = doc.cloneNode(true) as HTMLElement
  const originais = doc.querySelectorAll('input')
  copia.querySelectorAll('input').forEach((inp, k) => {
    const sp = document.createElement('span')
    sp.textContent = originais[k].value
    sp.style.display = 'block'
    sp.style.textAlign = getComputedStyle(originais[k]).textAlign
    inp.replaceWith(sp)
  })
  copia.querySelectorAll('[data-sem-imprimir]').forEach((n) => n.remove())
  return copia
}
// a caixa de correio de onde sai a cotação (a mesma do rodapé do documento)
const CONTA_VENDAS = 'vendas@visualdesignmoz.com'
// campo de texto em linha dentro da tabela: parece texto até se passar o rato ou escrever
const EDITAR = 'w-full min-w-0 rounded-[5px] border border-transparent bg-transparent px-1 py-0.5 text-inherit outline-none transition hover:border-zinc-300 focus:border-red-500 focus:bg-white'

function CampoTexto({ id, rotulo, valor, aoMudar, tipo = 'text', exemplo, somenteLeitura }: { id: string; rotulo: string; valor: string; aoMudar: (v: string) => void; tipo?: 'text' | 'number'; exemplo?: string; somenteLeitura?: boolean }) {
  return (
    <div>
      <label htmlFor={id} className={ROTULO}>
        {rotulo}
      </label>
      <input id={id} type={tipo} {...(tipo === 'number' ? { inputMode: 'decimal' as const, min: 0, step: 'any' } : {})} value={valor} placeholder={exemplo} readOnly={somenteLeitura} onChange={(e) => aoMudar(e.target.value)} className={CAMPO} />
    </div>
  )
}

const arredondar2 = (n: number) => Math.round(n * 100) / 100
const lerNumero = (s: string, padrao: number) => {
  const v = Number(s.trim().replace(',', '.'))
  return s.trim() !== '' && Number.isFinite(v) && v >= 0 ? v : padrao
}

export function CotacaoCliente({ itens, moeda, aoRemover, aoTrocar, aoAutorizado, encomenda, modoCliente, aoSincronizar, aplicarToken, aoTotais }: { /** administrador, encomenda do site: o subtotal sem IVA da factura (o da folha, com as edições), para o resumo da calculadora; null sem encomenda ou com a folha incompleta */ aoTotais?: (subtotalSemIva: number | null) => void; /** administrador: quando muda («Guardar» dos custos da remessa), uma encomenda já autorizada manda ao cliente os valores rectificados */ aplicarToken?: number; /** painel do cliente: chamado depois de a quantidade/produto editados passarem às linhas da encomenda */ aoSincronizar?: () => void; itens: ItemCotacao[]; moeda: string; /** painel do cliente: a mesma folha e as mesmas opções de edição, guardada por encomenda */ modoCliente?: boolean; encomenda?: { batchId: string; cliente: string; contacto: string; numero: string; email?: string; endereco?: string; itens?: { id: string; nome: string }[]; /** o cliente ainda não vê o valor: a equipa não o autorizou */ porResponder?: boolean }; aoRemover?: (id: number) => void; aoTrocar?: (id: number, sku: string) => Promise<void>; /** depois de autorizar o valor (a calculadora volta a ler o estado da encomenda) */ aoAutorizado?: () => void }) {
  // uma encomenda do site tem a sua folha guardada à parte («cotacao:<lote>»): o administrador na calculadora e o cliente no painel editam a mesma, e cada um vê o resultado final do outro
  const chaveEstado = encomenda ? (`cotacao:${encomenda.batchId}` as const) : ('cotacao' as const)
  const chaveImagens = encomenda ? (`cotacao-imagens:${encomenda.batchId}` as const) : ('cotacao-imagens' as const)
  const [cliente, setCliente] = useState('')
  // painel do cliente: a folha A4 encolhe à largura do ecrã (zoom) em vez de se cortar ou rolar de lado
  const caixaFolha = useRef<HTMLDivElement>(null)
  const [zoom, setZoom] = useState(1)
  useEffect(() => {
    const el = caixaFolha.current
    if (!modoCliente || !el) return
    const ro = new ResizeObserver(() => {
      const cs = getComputedStyle(el)
      setZoom(Math.min(1, (el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)) / 794) || 1)
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [modoCliente, caixaFolha.current])
  const [contacto, setContacto] = useState('')
  const [numero, setNumero] = useState('')
  // o número é escrito pelo sistema (série «COT ano/nnnn», como a factura): a chave identifica a cotação (o lote da encomenda do site, ou um código próprio da cotação livre)
  const [chave, setChave] = useState('')
  const [carregado, setCarregado] = useState(false)
  const aEmitir = useRef(false)
  const [data, setData] = useState('')
  const [validade, setValidade] = useState('10')
  const [prazo, setPrazo] = useState(PRAZO_PADRAO)
  const [pagamento, setPagamento] = useState(PAGAMENTO_PADRAO)
  const [ivaIncluido, setIvaIncluido] = useState(true)
  const [ivaPct, setIvaPct] = useState('16')
  const [personalizacao, setPersonalizacao] = useState<Record<number, string>>({})
  // a tabela da cotação edita-se aqui, sem mexer na calculadora: o que se escreve numa linha (nome, quantidade, preço) vale só para a cotação, as linhas
  // podem ser eliminadas e acrescentam-se outras; o que não se editou continua a seguir a calculadora
  const [edicoes, setEdicoes] = useState<Record<number, { nome?: string; unidades?: string; preco?: string; sku?: string }>>({})
  // fotos trocadas só para a cotação (escolhidas no computador, na foto grande): linha → imagem; guardam-se à parte, são grandes
  const [imagens, setImagens] = useState<Record<number, string>>({})
  const [aviso, setAviso] = useState('')
  // a tabela só mostra os campos editáveis e o eliminar/adicionar quando se clica em «Editar»; «Gravar» guarda e volta à vista normal
  const [editar, setEditar] = useState(false)

  // «Gravar»: guarda a cotação editada (campos, tabela, personalização) no servidor (tabela calculadora_estado) e volta a pô-la ao abrir
  const estado = { cliente, contacto, numero, chave, validade, prazo, pagamento, ivaIncluido, ivaPct, personalizacao, edicoes }
  // a folha (de que lote) que já foi lida do servidor: só depois disso o que se escreve se grava (senão os valores de partida apagavam o guardado)
  const [lido, setLido] = useState<string | null>(null)
  const aplicar = (g: Partial<typeof estado>) => {
    setCliente(g.cliente ?? '')
    setContacto(g.contacto ?? '')
    // números antigos escritos à mão não valem: só fica o que o sistema atribuiu (tem chave)
    if (g.chave) {
      setChave(g.chave)
      setNumero(g.numero ?? '')
    }
    setValidade(g.validade ?? '10')
    setPrazo(g.prazo || PRAZO_PADRAO)
    setPagamento(g.pagamento || PAGAMENTO_PADRAO)
    setIvaIncluido(g.ivaIncluido ?? true)
    setIvaPct(g.ivaPct ?? '16')
    setPersonalizacao(g.personalizacao ?? {})
    // painel do cliente: a quantidade é a da encomenda (do servidor); só vale o que o cliente escreve agora, nunca uma guardada antes
    setEdicoes(modoCliente ? Object.fromEntries(Object.entries(g.edicoes ?? {}).map(([k, { unidades: _antiga, ...resto }]) => (void _antiga, [k, resto]))) : (g.edicoes ?? {}))
  }
  const carregar = (lote: typeof encomenda) => {
    const id = lote?.batchId ?? ''
    const ch = lote ? (`cotacao:${id}` as const) : ('cotacao' as const)
    const chImg = lote ? (`cotacao-imagens:${id}` as const) : ('cotacao-imagens' as const)
    lerEstadoSeguro<Partial<typeof estado>>(ch).then(({ ok, estado: g }) => {
      // sem conseguir ler o que estava guardado (sessão expirada), nada se grava por cima: fica por carregar
      if (!ok) return
      // primeira vez nesta encomenda: parte dos dados da própria encomenda
      if (g) aplicar(g)
      else if (lote) aplicar({ cliente: lote.cliente, contacto: lote.contacto })
      setLido(id)
      setCarregado(true)
    })
    lerEstadoSeguro<Record<number, string>>(chImg).then(({ ok, estado: g }) => ok && setImagens(g ?? {}))
  }
  // a folha segue o que o outro painel (administrador ou cliente) gravou: lê de novo de tempos a tempos, nunca a meio de uma edição
  const aEditar = useRef(false)
  aEditar.current = editar
  useEffect(() => {
    if (!encomenda) return
    const t = window.setInterval(() => {
      if (aEditar.current || document.hidden) return
      lerEstadoSeguro<Partial<typeof estado>>(`cotacao:${encomenda.batchId}`).then(({ ok, estado: g }) => ok && g && !aEditar.current && aplicar(g))
    }, 20_000)
    return () => window.clearInterval(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [encomenda?.batchId])
  const cargaFeita = useRef(false)
  useEffect(() => {
    if (cargaFeita.current) return
    cargaFeita.current = true
    carregar(encomenda)
  }, [])
  // ao carregar outra encomenda do site na calculadora, a cotação passa a ser a dela (o que ficou guardado, ou a empresa, o responsável e o número); ao abrir a página não se mexe no que está guardado
  const encomendaAnterior = useRef(encomenda?.batchId)
  useEffect(() => {
    if (!encomenda || encomenda.batchId === encomendaAnterior.current) return
    encomendaAnterior.current = encomenda.batchId
    setLido(null)
    setNumero('')
    setChave('')
    setEdicoes({})
    setImagens({})
    carregar(encomenda)
  }, [encomenda])
  const gravar = async () => {
    const ok = await gravarEstado(chaveEstado, estado)
    if (!ok) setAviso('Não foi possível gravar a cotação no servidor.')
    if (ok && modoCliente) await sincronizarLinhas()
    return ok
  }
  // painel do cliente: a quantidade e o produto editados passam às linhas da encomenda (o valor por unidade é o do servidor, não o do navegador), para o administrador, o cartão e os pagamentos mostrarem o mesmo
  const sincronizarLinhas = async () => {
    if (!encomenda?.itens) return
    const pedidas = linhas.flatMap((l) => {
      const par = encomenda.itens?.[l.id - 1]
      return par && Number.isFinite(l.unidades) ? [{ id: par.id, quantidade: l.unidades, sku: edicoes[l.id]?.sku }] : []
    })
    if (!pedidas.length) return
    try {
      const j = (await (await fetch('/api/cotacoes/sincronizar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ batchId: encomenda.batchId, linhas: pedidas }) })).json()) as { success?: boolean; error?: string }
      if (!j.success) setAviso(j.error || 'Não foi possível actualizar a encomenda.')
      else aoSincronizar?.()
    } catch {
      setAviso('Não foi possível actualizar a encomenda.')
    }
  }

  // a data de hoje (só no navegador, para o servidor e o navegador não discordarem)
  useEffect(() => {
    const h = new Date()
    setData(`${String(h.getDate()).padStart(2, '0')}/${String(h.getMonth() + 1).padStart(2, '0')}/${h.getFullYear()}`)
  }, [])

  const ano = new Date().getFullYear()
  const iva = lerNumero(ivaPct, 16)
  const diasValidade = lerNumero(validade, 10)
  const personalizacaoDe = (id: number) => (personalizacao[id] ?? 'Logo impresso').trim()

  // cada linha: preço por unidade (com IVA, se vai incluído) arredondado a 2 casas, e o total = preço × unidades, para a tabela somar certo
  const fator = ivaIncluido ? 1 + iva / 100 : 1
  const numeroOuNaN = (t: string) => (t.trim() === '' ? NaN : Number(t.replace(/\s/g, '').replace(',', '.')))
  // numa encomenda do site a quantidade é a que o cliente definiu (só ele a edita, no painel dele) e o preço, no painel do cliente, é o que a equipa autorizou: as edições guardadas não os mudam
  const rotulos = [
    ...itens
      .map((i) => {
        const e = edicoes[i.id] ?? {}
        const preco = e.preco !== undefined && !modoCliente ? numeroOuNaN(e.preco) : i.preco
        return {
          id: i.id,
          nome: e.nome ?? i.nome,
          unidades: e.unidades !== undefined && (!encomenda || modoCliente) ? numeroOuNaN(e.unidades) : i.unidades,
          preco: encomenda ? arredondar2(preco) : preco,
        }
      }),
  ]
  const linhas = rotulos.map((i) => {
    const unidades = Number.isInteger(i.unidades) && i.unidades > 0 ? i.unidades : NaN
    const unitario = arredondar2(i.preco * fator)
    return {
      ...i,
      unidades,
      unitario: i.preco >= 0 ? unitario : NaN,
      total: arredondar2(unitario * unidades),
    }
  })
  const valido = linhas.length > 0 && linhas.every((l) => Number.isFinite(l.total))
  const somaLinhas = linhas.reduce((t, l) => t + (Number.isFinite(l.total) ? l.total : 0), 0)
  // no fim da cotação, sempre: subtotal (sem IVA), IVA e total da factura; com o IVA incluído nos preços, o subtotal e o IVA tiram-se do total
  // numa encomenda do site os totais são os da factura e do cartão do cliente (a soma sem IVA das linhas, o IVA sobre ela e o total), iguais nas duas folhas
  const daEncomenda = totaisDaEncomenda(linhas.map((l) => ({ precoSemIva: l.preco, unidades: l.unidades })), iva)
  const faturado = encomenda && !modoCliente && valido ? daEncomenda.subtotal : null
  useEffect(() => {
    aoTotais?.(faturado)
  }, [faturado])
  // o produto de uma linha mudou (o cliente trocou-o): o preço e o nome guardados só para a cotação deixam de valer e a linha segue o produto novo
  const nomesAntes = useRef<{ lote: string; nomes: Record<number, string> }>({ lote: '', nomes: {} })
  useEffect(() => {
    const lote = encomenda?.batchId ?? ''
    const antes = nomesAntes.current.lote === lote ? nomesAntes.current.nomes : {}
    const trocadas = itens.filter((i) => antes[i.id] !== undefined && antes[i.id] !== i.nome).map((i) => i.id)
    nomesAntes.current = { lote, nomes: Object.fromEntries(itens.map((i) => [i.id, i.nome])) }
    if (!trocadas.length || !encomenda || modoCliente) return
    setEdicoes((d) => Object.fromEntries(Object.entries(d).map(([k, v]) => (trocadas.includes(Number(k)) ? [k, (({ nome: _n, preco: _p, ...resto }) => (void _n, void _p, resto))(v)] : [k, v]))))
  }, [itens])
  const subtotal = encomenda ? daEncomenda.subtotal : ivaIncluido ? arredondar2(somaLinhas / (1 + iva / 100)) : somaLinhas
  const ivaValor = encomenda ? daEncomenda.ivaValor : ivaIncluido ? arredondar2(somaLinhas - subtotal) : arredondar2(somaLinhas * (iva / 100))
  const totalAPagar = encomenda ? daEncomenda.total : ivaIncluido ? somaLinhas : somaLinhas + ivaValor
  const nomeCliente = cliente.trim()
  // o e-mail vai numa linha própria: tira-se do contacto, onde estava junto (cotações guardadas antes)
  const contactoSemEmail = encomenda?.email ? contacto.split(' · ').filter((x) => x.trim().toLowerCase() !== encomenda.email!.toLowerCase()).join(' · ') : contacto

  // numa encomenda do site, as condições de pagamento por omissão trazem os valores que o cliente paga (os mesmos do checkout e da factura: adiantamento e remanescente sobre o total com IVA)
  const divisao = encomendaPaymentSplit(daEncomenda.subtotal)
  const pctAdiantamento = Math.round(ENCOMENDA_ADIANTAMENTO_RATE * 100)
  const pagamentoNaFolha = encomenda && pagamento === PAGAMENTO_PADRAO && valido
    ? `${pctAdiantamento}% do valor da encomenda (${valor2(divisao.adiantamentoMt)} ${moeda}) com a aprovação e ${100 - pctAdiantamento}% (${valor2(divisao.remanescenteMt)} ${moeda}) na entrega`
    : pagamento

  // autorizar o valor: só a equipa o faz, num botão (nada chega ao cliente antes). Cada linha vai pela sua ligação à encomenda (não pelo nome) e o servidor grava o preço sem IVA com a
  // quantidade que o CLIENTE definiu; na primeira vez o cliente recebe um só e-mail a avisar que a cotação já está no painel dele
  const [aAutorizar, setAAutorizar] = useState(false)
  const [confirmacao, setConfirmacao] = useState('')
  const autorizar = async () => {
    if (!encomenda || modoCliente) return
    const precos = linhas.map((l) => ({ id: itens.find((i) => i.id === l.id)?.linhaId, precoUnitarioMt: l.preco }))
    if (precos.some((p) => !p.id || !(p.precoUnitarioMt > 0))) {
      setConfirmacao('')
      setAviso('Há produtos sem valor ou que não são da encomenda do cliente: só se autorizam os produtos que ele pediu.')
      return
    }
    setAAutorizar(true)
    setAviso('')
    setConfirmacao('')
    try {
      const r = await fetch(`/api/admin/cotacoes/${encomenda.batchId}/autorizar`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ precos }) })
      const j = (await r.json().catch(() => null)) as { success?: boolean; error?: string; enviado?: boolean } | null
      if (!r.ok || !j?.success) return setAviso(j?.error || 'Não foi possível autorizar a cotação.')
      setConfirmacao(j.enviado ? 'Valor autorizado: o cliente foi avisado por e-mail e já vê a cotação no painel.' : 'Valor actualizado no painel do cliente.')
      aoAutorizado?.()
    } catch {
      setAviso('Não foi possível autorizar a cotação.')
    } finally {
      setAAutorizar(false)
    }
  }
  // «Gravar» (administrador): com o valor já autorizado, os valores editados na folha seguem logo para a cotação e o total do cliente (sem novo e-mail); antes de autorizado o cliente não recebe nada
  const enviarAoGravar = useRef(false)
  useEffect(() => {
    if (editar || !enviarAoGravar.current) return
    enviarAoGravar.current = false
    if (encomenda && !modoCliente && !encomenda.porResponder && valido) void autorizar()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editar])
  // «Guardar» dos custos da remessa: com o valor já autorizado, a rectificação segue para o cliente (sem novo e-mail), para as duas folhas ficarem iguais; antes de autorizado o cliente não recebe nada
  const tokenVisto = useRef(aplicarToken ?? 0)
  useEffect(() => {
    if (!aplicarToken || aplicarToken === tokenVisto.current) return
    tokenVisto.current = aplicarToken
    if (encomenda && !modoCliente && !encomenda.porResponder && valido && !editar) void autorizar()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aplicarToken])
  // enquanto o cliente não vê o valor, nada da folha lhe chega (nem a cópia em HTML): a cópia só se grava depois de autorizado
  const copiaChave = valido && !editar && encomenda && !modoCliente && !encomenda.porResponder ? JSON.stringify([encomenda.batchId, estado, itens]) : ''
  useEffect(() => {
    if (!copiaChave || !encomenda) return
    const t = window.setTimeout(() => {
      const doc = document.getElementById(ID_DOCUMENTO)
      if (!doc) return
      const copia = copiaLimpa(doc)
      copia.querySelectorAll('img').forEach((img) => {
        img.setAttribute('src', img.src)
        img.removeAttribute('srcset')
      })
      fetch(`/api/admin/cotacoes/${encomenda.batchId}/copia`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ html: copia.outerHTML }) }).catch(() => undefined)
    }, 1200)
    return () => window.clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [copiaChave])

  // pede o número ao sistema assim que há cotação: a mesma chave devolve sempre o mesmo número, e guarda-se logo para não gastar outro ao reabrir
  const chaveDevida = encomenda?.batchId ?? chave
  useEffect(() => {
    if (!carregado || lido !== (encomenda?.batchId ?? '') || !valido || aEmitir.current || (numero && (!encomenda || chave === encomenda.batchId))) return
    aEmitir.current = true
    const k = chaveDevida || crypto.randomUUID()
    fetch('/api/admin/cotacoes/numero', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chave: k }) })
      .then((r) => r.json())
      .then((j: { numero?: string }) => {
        if (!j.numero) throw new Error()
        setChave(k)
        setNumero(j.numero)
        return gravarEstado(chaveEstado, { ...estado, chave: k, numero: j.numero })
      })
      .catch(() => setAviso('Não foi possível obter o número da cotação do sistema.'))
      .finally(() => {
        aEmitir.current = false
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [carregado, lido, valido, numero, chave, encomenda?.batchId])

  // o que se escreve (cliente, contacto, prazo…) fica guardado sozinho um instante depois, sem carregar em «Gravar»: ao recarregar a página volta tudo
  const estadoTexto = JSON.stringify(estado)
  useEffect(() => {
    if (!carregado || lido !== (encomenda?.batchId ?? '')) return
    const t = window.setTimeout(() => void gravarEstado(chaveEstado, estado), 600)
    return () => window.clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [carregado, lido, estadoTexto])

  // as fotos trocadas guardam-se sozinhas (e só depois de lidas as guardadas, para não as apagar)
  const imagensLidas = useRef(false)
  useEffect(() => {
    if (!carregado || lido !== (encomenda?.batchId ?? '')) return
    if (!imagensLidas.current) {
      imagensLidas.current = true
      return
    }
    const t = window.setTimeout(() => void gravarEstado(chaveImagens, imagens), 600)
    return () => window.clearTimeout(t)
  }, [carregado, lido, imagens])

  // miniatura do produto no início de cada linha (só se o nome for igual ao de um produto do catálogo)
  const fotoDe = useFotosProdutos(linhas.map((i) => i.nome))

  // edição em linha: o preço que se escreve é o da tabela (com IVA, se vai incluído); guarda-se sem IVA, e enquanto se escreve mostra-se o texto tal como está
  const [foco, setFoco] = useState<{ id: number; texto: string } | null>(null)
  // painel do cliente: trocar por um produto semelhante leva o nome do produto novo; o servidor refaz o valor por unidade de acordo com o produto novo e o cliente não depende da equipa (a calculadora, no administrador, troca pela lista própria)
  const trocarCliente = async (id: number, sku: string) => {
    try {
      const j = (await (await fetch(`/api/brindes/valor?sku=${encodeURIComponent(sku)}`)).json()) as { success?: boolean; nome?: string }
      if (!j.success || !j.nome) throw new Error()
      mudarLinha(id, 'nome', j.nome)
      mudarLinha(id, 'sku', sku)
    } catch {
      setAviso('Não foi possível trocar o produto.')
    }
  }
  const mudarLinha = (id: number, campo: 'nome' | 'unidades' | 'preco' | 'sku', v: string) => setEdicoes((d) => ({ ...d, [id]: { ...d[id], [campo]: v } }))
  const mudarPreco = (id: number, texto: string) => {
    setFoco({ id, texto })
    const n = numeroOuNaN(texto)
    mudarLinha(id, 'preco', Number.isFinite(n) ? String(n / fator) : texto)
  }
  // um produto da calculadora remove-se da calculadora (é o mesmo «Remover» da lista de produtos)
  const eliminar = (id: number) => aoRemover?.(id)
  // «Adicionar produto»: grava a cotação e vai ao catálogo; ao adicionar lá um produto, o catálogo volta aqui (ver pedido.ts)
  const acrescentar = async () => {
    await gravar()
    try {
      sessionStorage.setItem(
        'vd-cotacao-retorno',
        JSON.stringify({
          url: window.location.pathname + window.location.search,
          ate: Date.now() + 30 * 60 * 1000,
        }),
      )
    } catch {
      /* sem armazenamento: não há regresso automático */
    }
    window.location.assign('/brindes')
  }
  // «Editar» (sem texto à volta) fica na própria cotação, a seguir ao botão de imprimir; «Gravar» guarda e volta à vista normal
  const botoesEditar = (
    <>
      {editar ? (
        <button
          type="button"
          onClick={() => {
            void gravar()
            enviarAoGravar.current = true
            setEditar(false)
          }}
          className="inline-flex cursor-pointer items-center rounded-[5px] bg-red-600 px-4 py-1.5 text-sm font-bold text-white shadow-sm transition hover:bg-red-700"
        >
          Gravar
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setEditar(true)}
          className="inline-flex cursor-pointer items-center rounded-[5px] border border-slate-300 bg-white px-4 py-1.5 text-sm font-bold text-slate-700 shadow-sm transition hover:border-red-500 hover:text-red-600 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200"
        >
          Editar
        </button>
      )}
      {encomenda && !modoCliente && !editar && (
        <button
          type="button"
          onClick={() => void autorizar()}
          disabled={aAutorizar}
          className="inline-flex cursor-pointer items-center rounded-[5px] bg-red-600 px-4 py-1.5 text-sm font-bold text-white shadow-sm transition hover:bg-red-700 disabled:cursor-default disabled:opacity-60"
        >
          {encomenda.porResponder ? 'Autorizar e enviar ao cliente' : 'Actualizar o valor do cliente'}
        </button>
      )}
      {editar && Object.keys(edicoes).length > 0 && (
        <button type="button" onClick={() => setEdicoes({})} className="inline-flex cursor-pointer items-center rounded-[5px] border border-slate-300 bg-transparent px-4 py-1.5 text-sm font-bold text-slate-700 transition hover:border-red-500 hover:text-red-600 dark:border-slate-600 dark:text-slate-200">
          Repor os produtos da calculadora
        </button>
      )}
    </>
  )

  // partilhar a cotação: o e-mail abre o VhostMail com uma mensagem nova, já com a cotação em anexo (PDF igual à folha); o WhatsApp abre com o resumo escrito; nada se envia daqui
  const textoCotacao = () =>
    [
      `Cotação VisualDesign Nº ${numeroCurto(numero.trim()) || '______'}`,
      nomeCliente ? `Cliente: ${nomeCliente}` : '',
      '',
      ...linhas.map((l) => `- ${l.nome}: ${l.unidades} × ${valor2(l.unitario)} = ${valor2(l.total)} ${moeda}`),
      '',
      `Subtotal (sem IVA): ${valor2(subtotal)} ${moeda}`,
      `IVA (${iva}%): ${valor2(ivaValor)} ${moeda}`,
      `TOTAL DA FACTURA: ${valor2(totalAPagar)} ${moeda}`,
      `Validade: ${diasValidade} dias a contar da entrega da cotação`,
    ]
      .filter((l, k, a) => l !== '' || a[k - 1] !== '')
      .join('\n')
  const assuntoCotacao = `Cotação VisualDesign Nº ${numeroCurto(numero.trim()) || '______'}`
  const vh = useContext(VHContext)
  // o PDF da folha da cotação, igual ao que se vê (usado no e-mail e no WhatsApp)
  async function pdfDaCotacao(): Promise<{ nome: string; b64: string } | null> {
    const doc = document.getElementById(ID_DOCUMENTO)
    if (!doc) return null
    setAviso('')
    try {
      const b64 = await pdfDaFolha(copiaLimpa(doc), doc)
      return { nome: `Cotacao-${(numero.trim() || `COT ${ano}`).replace(/[^\w.-]+/g, '-')}.pdf`, b64 }
    } catch {
      setAviso('Não foi possível preparar a cotação em PDF.')
      return null
    }
  }
  async function enviarPorEmail() {
    // fora do painel não há VhostMail: abre o programa de e-mail do utilizador, como antes
    if (!vh) {
      window.location.href = `mailto:?subject=${encodeURIComponent(assuntoCotacao)}&body=${encodeURIComponent(textoCotacao())}`
      return
    }
    const pdf = await pdfDaCotacao()
    if (!pdf) return
    // o PDF vai inteiro como anexo (o mesmo que se descarrega); o texto da mensagem é só o aviso, sem repetir os itens
    sessionStorage.setItem('vd-vhostmail-novo', JSON.stringify({ para: encomenda?.email ?? '', assunto: assuntoCotacao, texto: `Bom dia,\n\nSegue em anexo a cotação Nº ${numeroCurto(numero.trim()) || '____'}${nomeCliente ? ` (${nomeCliente})` : ''}, em PDF.\n\nCumprimentos,\nVisualDesign`, anexo: { nome: pdf.nome, tipo: 'application/pdf', b64: pdf.b64 } }))
    vh.nav('/utilizador/email/vhostmail/entrada/' + encodeURIComponent(CONTA_VENDAS))
  }
  // WhatsApp: no telemóvel partilha o próprio PDF; no computador o PDF descarrega e o WhatsApp abre para o anexar (uma ligação do WhatsApp não leva ficheiros)
  async function enviarPorWhatsapp() {
    const pdf = await pdfDaCotacao()
    if (!pdf) return
    const ficheiro = new File([Uint8Array.from(atob(pdf.b64), (c) => c.charCodeAt(0))], pdf.nome, { type: 'application/pdf' })
    // a folha de partilha só serve no telemóvel (lá o WhatsApp aparece nela); no computador (Mac) não traz o WhatsApp, por isso descarrega-se o PDF e abre-se o WhatsApp
    const telemovel = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
    if (telemovel && navigator.canShare?.({ files: [ficheiro] })) {
      try {
        await navigator.share({ files: [ficheiro], title: assuntoCotacao })
        return
      } catch (e) {
        if ((e as Error).name === 'AbortError') return
      }
    }
    const a = document.createElement('a')
    a.href = URL.createObjectURL(ficheiro)
    a.download = pdf.nome
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 10000)
    window.open(`https://wa.me/?text=${encodeURIComponent(`${assuntoCotacao} (PDF em anexo)`)}`, '_blank', 'noopener')
    setAviso('O PDF foi descarregado: anexe-o na conversa do WhatsApp.')
  }
  const botaoPartilha = 'inline-flex cursor-pointer items-center gap-1.5 rounded-[5px] border border-slate-300 bg-white px-4 py-1.5 text-sm font-bold text-slate-700 shadow-sm transition hover:border-red-500 hover:text-red-600 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200'
  const partilhar = (
    <>
      <button type="button" onClick={enviarPorEmail} className={botaoPartilha}>
        <Mail className="h-4 w-4" aria-hidden />
        E-mail
      </button>
      <button type="button" onClick={enviarPorWhatsapp} className={botaoPartilha}>
        <MessageCircle className="h-4 w-4" aria-hidden />
        WhatsApp
      </button>
    </>
  )

  const textoQtd = (id: number, n: number) => edicoes[id]?.unidades ?? (Number.isFinite(n) ? String(n) : '')

  async function imprimir() {
    const doc = document.getElementById(ID_DOCUMENTO)
    if (!doc) return
    setAviso('')
    await imprimirFolha(copiaLimpa(doc), `Cotação ${numeroCurto(numero.trim())}${nomeCliente ? ` · ${nomeCliente}` : ''}`)
  }

  return (
    <div className={modoCliente ? '' : CARTAO}>
      {!modoCliente && <h2 className={TITULO}>Cotação ao cliente</h2>}
      {aviso && <p className="mt-2 text-sm font-semibold text-red-600">{aviso}</p>}
      {confirmacao && <p className="mt-2 text-sm font-semibold text-emerald-700">{confirmacao}</p>}

      {/* no painel do cliente só se vê a folha: os dados (cliente, número, prazos, IVA…) são do administrador e vêm da base de dados */}
      {!modoCliente && (
        <>
      <div className="mt-4 grid grid-cols-2 gap-3 @xl:grid-cols-3">
        <CampoTexto id="cci-cot-cliente" rotulo="Cliente" valor={cliente} aoMudar={setCliente} exemplo="Nome da empresa" />
        <CampoTexto id="cci-cot-contacto" rotulo="Contacto" valor={contacto} aoMudar={setContacto} exemplo="Nome e telefone" />
        <CampoTexto id="cci-cot-numero" rotulo="Número da cotação" valor={numero} aoMudar={() => undefined} somenteLeitura exemplo="Atribuído pelo sistema" />
        <CampoTexto id="cci-cot-data" rotulo="Data da cotação" valor={data} aoMudar={setData} />
        <CampoTexto id="cci-cot-validade" rotulo="Validade (dias)" valor={validade} aoMudar={setValidade} tipo="number" />
        <CampoTexto id="cci-cot-prazo" rotulo="Prazo de entrega" valor={prazo} aoMudar={setPrazo} exemplo="Ex.: 15 dias úteis" />
        <div className="col-span-2 @xl:col-span-3">
          <CampoTexto id="cci-cot-pagamento" rotulo="Condições de pagamento" valor={pagamento} aoMudar={setPagamento} exemplo="Ex.: 50% com a encomenda e 50% na entrega" />
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-end gap-x-4 gap-y-3">
        <div className="w-20">
          <CampoTexto id="cci-cot-iva" rotulo="Taxa do IVA (%)" valor={ivaPct} aoMudar={setIvaPct} tipo="number" />
        </div>
        <label htmlFor="cci-cot-iva-incl" className="flex cursor-pointer items-center gap-2.5 pb-2 text-sm text-slate-700 dark:text-slate-300">
          <input id="cci-cot-iva-incl" type="checkbox" checked={ivaIncluido} onChange={(e) => setIvaIncluido(e.target.checked)} className="h-4 w-4 shrink-0 accent-red-600" />
          <span>Preços com o IVA incluído</span>
        </label>
      </div>
        </>
      )}

      {!valido ? (
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <p className={NOTA}>A cotação aparece aqui quando os produtos e os custos acima estiverem todos preenchidos.</p>
          {botoesEditar}
          {editar && (
            <button
              type="button"
              onClick={acrescentar}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-[5px] border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-red-500 hover:text-red-600 dark:border-slate-700 dark:text-slate-300"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden />
              Adicionar produto
            </button>
          )}
        </div>
      ) : (
        <div ref={caixaFolha} className="mt-6 rounded-xl bg-slate-100 p-3 dark:bg-slate-800 @xl:p-5">
          {/* o botão fica na própria cotação, por cima da folha */}
          <div className="mx-auto mb-3 flex w-[210mm] max-w-full flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => void imprimir()}
              className="inline-flex cursor-pointer items-center gap-2 rounded-[5px] bg-red-600 px-4 py-1.5 text-sm font-bold text-white shadow-sm transition hover:bg-red-700"
            >
              <Printer className="h-4 w-4" aria-hidden />
              Imprimir ou guardar em PDF
            </button>
            {botoesEditar}
          </div>
          <div className="overflow-x-auto" style={modoCliente ? ({ zoom } as React.CSSProperties) : undefined}>
            {/* a folha única; é o que se imprime */}
            <FolhaDocumento
              id={ID_DOCUMENTO}
              titulo="COTAÇÃO"
              numero={numeroCurto(numero.trim()) || '______'}
              nome={nomeCliente || '[NOME DO CLIENTE]'}
              dados={
                <>
                  {encomenda?.endereco && <p>{encomenda.endereco}</p>}
                  {contactoSemEmail.trim() && <p>Contacto: {contactoSemEmail.trim()}</p>}
                  {encomenda?.email && <p>{encomenda.email}</p>}
                </>
              }
              totais={<TotaisDocumento linhas={[['Subtotal (sem IVA)', valor2(subtotal)], [`IVA (${iva}%)`, valor2(ivaValor)]]} total={['TOTAL DA FACTURA', valor2(totalAPagar)]} />}
              nota={
                <>
                  <p>{ivaIncluido ? `Preços por unidade com logo e IVA de ${iva}% incluídos.` : 'Preços por unidade com logo, sem IVA.'} Prazo de entrega: {prazo.trim() || '[PRAZO]'}.</p>
                  <p>Pagamento: {pagamentoNaFolha.trim() || '[CONDIÇÕES DE PAGAMENTO]'}.</p>
                  <MeiosDePagamento />
                </>
              }
              data={data}
              rodape={`Cotação válida por ${diasValidade} dias contados a partir da data da recepção.`}
            >
              <table className="mt-4 w-full border-collapse text-left">
                <CabecalhoTabela colunas={[{ t: 'Produto', larga: true }, { t: 'Descrição' }, { t: 'Qtd.', direita: true }, { t: 'P.un.', direita: true }, { t: 'Total', direita: true }]} />
                <tbody>
                  {linhas.map((l, k) => (
                    // linhas intercaladas com fundo cinzento claro (também na folha impressa)
                    <LinhaTabela key={l.id} k={k}>
                      <td className="px-2 py-2">
                        <div className="flex items-center gap-2.5">
                          {(imagens[l.id] || fotoDe(l.nome)) && (
                            <Miniatura
                              src={imagens[l.id] || fotoDe(l.nome)}
                              personalizada={!!imagens[l.id]}
                              aoTrocar={(d) =>
                                setImagens((m) => {
                                  const { [l.id]: _antiga, ...resto } = m
                                  void _antiga
                                  return d ? { ...resto, [l.id]: d } : resto
                                })
                              }
                            />
                          )}
                          {editar ? (
                            <input type="text" aria-label="Produto" value={l.nome} onChange={(e) => mudarLinha(l.id, 'nome', e.target.value)} className={`${EDITAR} text-[11px] font-bold leading-tight`} />
                          ) : (
                            <span className="font-bold leading-tight">{l.nome}</span>
                          )}
                          {editar && (aoTrocar || modoCliente) && (
                            <SeletorSemelhantes
                              nome={l.nome}
                              aoEscolher={async (sku) => {
                                if (!aoTrocar) return trocarCliente(l.id, sku)
                                await aoTrocar(l.id, sku)
                                // a troca dá o nome e o preço do produto novo: largam-se as edições anteriores destes dois campos
                                setEdicoes((d) => {
                                  const { nome, preco, ...resto } = d[l.id] ?? {}
                                  void nome
                                  void preco
                                  return { ...d, [l.id]: resto }
                                })
                              }}
                            />
                          )}
                          {editar && aoRemover && itens.length > 1 && (
                            <button type="button" data-sem-imprimir onClick={() => eliminar(l.id)} className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-[5px] px-2 py-1 text-xs font-semibold text-red-600 transition hover:bg-red-50">
                              <Trash2 className="h-3.5 w-3.5" aria-hidden />
                              Remover
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="w-28 whitespace-nowrap px-2 py-2">
                        {editar ? (
                          <input
                            type="text"
                            aria-label="Personalização"
                            value={personalizacao[l.id] ?? 'Logo impresso'}
                            onChange={(e) =>
                              setPersonalizacao((p) => ({
                                ...p,
                                [l.id]: e.target.value,
                              }))
                            }
                            className={EDITAR}
                          />
                        ) : (
                          personalizacaoDe(l.id)
                        )}
                      </td>
                      <td className="w-16 px-2 py-2">
                        {editar && (!encomenda || modoCliente) ? (
                          <input type="text" inputMode="numeric" aria-label="Quantidade" value={textoQtd(l.id, l.unidades)} onChange={(e) => mudarLinha(l.id, 'unidades', e.target.value)} className={`${EDITAR} text-right tabular-nums`} />
                        ) : (
                          <span className="block text-right tabular-nums">{Number.isFinite(l.unidades) ? l.unidades : '–'}</span>
                        )}
                      </td>
                      <td className="w-24 px-2 py-2">
                        {editar && !modoCliente ? (
                          <input
                            type="text"
                            inputMode="decimal"
                            aria-label="Preço unitário"
                            value={foco?.id === l.id ? foco.texto : Number.isFinite(l.unitario) ? valor2(l.unitario) : ''}
                            onChange={(e) => mudarPreco(l.id, e.target.value)}
                            readOnly={modoCliente}
                            onBlur={() => setFoco(null)}
                            className={`${EDITAR} text-right tabular-nums`}
                          />
                        ) : (
                          <span className="block text-right tabular-nums">{Number.isFinite(l.unitario) ? valor2(l.unitario) : '–'}</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-2 py-2 text-right tabular-nums">{valor2(l.total)}</td>
                    </LinhaTabela>
                  ))}
                  {editar && (
                    <tr data-sem-imprimir>
                      <td colSpan={5} className="px-3 py-2">
                        <button
                          type="button"
                          onClick={acrescentar}
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-[5px] border border-dashed border-zinc-300 px-3 py-1.5 text-xs font-semibold text-zinc-600 transition hover:border-red-500 hover:text-red-600"
                        >
                          <Plus className="h-3.5 w-3.5" aria-hidden />
                          Adicionar produto
                        </button>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </FolhaDocumento>
          </div>
          <div className="mx-auto mt-3 flex w-[210mm] max-w-full flex-wrap items-center justify-end gap-2">{partilhar}</div>
        </div>
      )}
      {!modoCliente && <p className={`${NOTA} mt-3`}>Os preços da cotação são os preços de venda calculados acima (o custo por unidade com a margem bruta pretendida). O IVA da venda soma-se por cima, à taxa que indicar.</p>}
    </div>
  )
}
