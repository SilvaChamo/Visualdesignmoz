'use client'

// Admin › Contabilidade › Cotação: a lista das cotações escritas à mão e a folha onde se criam e editam. A folha é a aprovada pelo Silva
// (12/12/2026): escrevem-se os dados da empresa e as linhas; número, data, totais e adiantamento saem sozinhos.

import { useContext, useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { ArrowLeft, Mail, Plus, Printer, Save, Trash2 } from 'lucide-react'
import { VHContext } from '../context'
import { DataTable } from '../paginas/componentes'
import { pdfDaFolha } from './cotacao-pdf'
import { Miniatura, reduzirImagem, useFotosProdutos } from './fotos-produtos'
import { ENCOMENDA_ADIANTAMENTO_RATE } from '@/lib/encomenda-checkout'
import { numeroCurto as curto, valor2 } from '@/lib/cotacao-totais'
import { CONTA_BANCARIA, CabecalhoTabela, FolhaAjustada, FolhaDocumento, MeiosDePagamento, TotaisDocumento, imprimirFolha } from '@/components/documents/VisualDesignDocument'

interface Linha {
  id: number
  nome: string
  descricao: string
  qtd: string
  preco: string
  /** foto do produto: a escolhida no computador ou a do catálogo (como na calculadora) */
  imagem?: string
}
interface Rascunho {
  /** número da conta bancária que sai na nota de pagamento */
  conta: string
  /** a cotação guardada na lista (vazio enquanto é nova) */
  id: string
  cliente: string
  endereco: string
  contacto: string
  nuit: string
  linhas: Linha[]
  /** chave da cotação na série de números do sistema: a mesma chave devolve sempre o mesmo número */
  chave: string
  numero: string
  data: string
}

const VAZIO: Rascunho = { id: '', conta: CONTA_BANCARIA, cliente: '', endereco: '', contacto: '', nuit: '', linhas: [], chave: '', numero: '', data: '' }
// o rascunho fica no navegador, para um recarregar da página não apagar o que se escreveu
const GUARDADO = 'vd-cotacao-manual'
const ID_DOCUMENTO = 'cotacao-manual-documento'
const API = '/api/admin/cotacoes/manuais'
const CONTA_VENDAS = 'vendas@visualdesignmoz.com'
const IVA = 16
const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro']
const BOTAO = 'inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[5px] px-3 text-[13px] font-bold transition disabled:opacity-60'

const SECUNDARIO = 'border border-slate-300 bg-white text-slate-700 hover:border-red-500 hover:text-red-600 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200'

const arredondar2 = (n: number) => Math.round(n * 100) / 100
/** aceita «2088», «2 088,50», «2.088» e «37,12» */
function lerNumero(texto: string): number {
  let t = texto.replace(/\s/g, '')
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) t = t.replace(/\./g, '')
  t = t.replace(',', '.')
  return t === '' ? NaN : Number(t)
}
const hoje = () => {
  const d = new Date()
  return `${d.getDate()} de ${MESES[d.getMonth()]} de ${d.getFullYear()}`
}

// preço por unidade com o IVA incluído; total da linha = preço × quantidade
function comTotais(linhas: Linha[]) {
  return linhas.map((l) => {
    const qtd = lerNumero(l.qtd)
    const preco = lerNumero(l.preco)
    return { ...l, total: qtd > 0 && preco >= 0 ? arredondar2(arredondar2(preco) * qtd) : NaN }
  })
}
const somar = (linhas: { total: number }[]) => arredondar2(linhas.reduce((s, l) => s + (Number.isFinite(l.total) ? l.total : 0), 0))

// uma linha toda em branco não conta: não sai na cotação
const preenchida = (l: Linha) => !!l.imagem || [l.nome, l.descricao, l.qtd, l.preco].some((v) => v.trim())

/** Os campos passam a texto; o que ficou por preencher sai da folha inteiro, para não deixar espaço. */
function copiaFinal(doc: HTMLElement): HTMLElement {
  const copia = doc.cloneNode(true) as HTMLElement
  copia.querySelectorAll('[data-sem-imprimir]').forEach((n) => n.remove())
  copia.querySelectorAll('[data-linha]').forEach((n) => {
    const alvo = n.closest('tr') ?? n
    if (Array.from(alvo.querySelectorAll('[data-exemplo]')).every((t) => !t.textContent?.trim())) alvo.remove()
  })
  copia.querySelectorAll<HTMLElement>('tbody [data-linha]').forEach((marca, i) => {
    marca.closest('tr')!.style.cssText = i % 2 ? 'background-color:#f4f4f5;-webkit-print-color-adjust:exact;print-color-adjust:exact' : ''
    // as linhas vazias saíram: os números voltam a seguir
    const ordem = marca.querySelector('[data-ordem]')
    if (ordem) ordem.textContent = String(i + 1)
  })
  copia.querySelectorAll<HTMLElement>('[data-exemplo]').forEach((t) => {
    const escrito = (t.textContent ?? '').trim()
    t.textContent = t.dataset.dinheiro !== undefined ? valor2(lerNumero(escrito)) : escrito
    for (const a of ['contenteditable', 'data-exemplo', 'role', 'tabindex']) t.removeAttribute(a)
  })
  return copia
}

/** Texto da folha que se escreve no próprio sítio: parece a cotação pronta, clica-se e edita-se. Não é um campo, para o estilo do painel não lhe pôr caixa nem ícone. */
function Texto({ exemplo, valor, aoMudar, aoSair, dinheiro, className = '' }: { exemplo: string; valor: string; aoMudar: (v: string) => void; aoSair?: (v: string) => void; dinheiro?: boolean; className?: string }) {
  const el = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (el.current && el.current.textContent !== valor) el.current.textContent = valor
  }, [valor])
  return (
    <span
      ref={el}
      role="textbox"
      tabIndex={0}
      aria-label={exemplo}
      contentEditable="plaintext-only"
      suppressContentEditableWarning
      data-exemplo={exemplo}
      data-dinheiro={dinheiro ? '' : undefined}
      onInput={(e) => aoMudar(e.currentTarget.textContent ?? '')}
      onBlur={(e) => aoSair?.(e.currentTarget.textContent ?? '')}
      onKeyDown={(e) => {
        if (e.key !== 'Enter') return
        e.preventDefault()
        e.currentTarget.blur()
      }}
      className={`cot-escrever inline-block cursor-text outline-none empty:before:text-zinc-400 empty:before:content-[attr(data-exemplo)] ${className || 'min-w-[2ch]'}`}
    />
  )
}

type Aberta = { inicial: Rascunho; enviar?: boolean }

export function CotacaoManual() {
  const [aberta, setAberta] = useState<Aberta | null>(null)
  if (aberta) return <Folha key={aberta.inicial.id || 'nova'} {...aberta} aoVoltar={() => setAberta(null)} />
  return <Lista aoAbrir={setAberta} />
}

// a lista já lida aparece logo ao voltar; o servidor confirma por trás
let listaLida: Rascunho[] | null = null

function Lista({ aoAbrir }: { aoAbrir: (a: Aberta) => void }) {
  const [lista, setLista] = useState<Rascunho[] | null>(listaLida)
  const [aviso, setAviso] = useState('')

  useEffect(() => {
    fetch(API)
      .then((res) => res.json())
      .then((j: { success?: boolean; cotacoes?: Rascunho[]; error?: string }) => {
        if (!j.success) throw new Error(j.error)
        listaLida = (j.cotacoes ?? []).map((c) => ({ ...VAZIO, ...c }))
        setLista(listaLida)
      })
      .catch(() => {
        setLista(listaLida ?? [])
        setAviso('Não foi possível ler as cotações.')
      })
  }, [])

  // a cotação nova continua o que ficou escrito e por guardar (neste navegador)
  const criar = () => {
    let rascunho: Partial<Rascunho> = {}
    try {
      rascunho = JSON.parse(localStorage.getItem(GUARDADO) || '{}') as Partial<Rascunho>
    } catch {
      /* rascunho estragado: começa vazio */
    }
    aoAbrir({ inicial: { ...VAZIO, ...rascunho, id: '' } })
  }
  async function eliminar(c: Rascunho) {
    if (!window.confirm(`Eliminar a cotação ${c.numero} de ${c.cliente}? Não se pode recuperar.`)) return
    const j = (await (await fetch(API, { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: c.id }) })).json().catch(() => null)) as { success?: boolean } | null
    if (j?.success) setLista((listaLida = (lista ?? []).filter((x) => x.id !== c.id)))
    else setAviso('Não foi possível eliminar a cotação.')
  }

  return (
    <div className="w-full">
      {aviso && <p className="mb-2 text-[13px] font-semibold text-red-600">{aviso}</p>}
      <DataTable<Rascunho>
        id="cotacoes-manuais"
        rows={lista ?? []}
        rowKey={(c) => c.id}
        rowSort={(a, b) => b.numero.localeCompare(a.numero)}
        empty={lista ? 'Ainda não há cotações' : 'A ler…'}
        fimBarra={
          <button type="button" className="btn r mb-4" onClick={criar}>
            <i className="fa-solid fa-plus" />
            <span>Criar cotação</span>
          </button>
        }
        tituloAcoes="Opções"
        cols={[
          { k: 'n', t: 'Nº', sort: (c) => c.numero, cell: (c) => c.numero },
          { k: 'c', t: 'Cliente', sort: (c) => c.cliente, cell: (c) => c.cliente },
          { k: 'd', t: 'Data', cell: (c) => c.data },
          { k: 't', t: 'Total', sort: (c) => somar(comTotais(c.linhas)), cell: (c) => valor2(somar(comTotais(c.linhas))) },
        ]}
        actions={(c) => (
          <span className="dns-acoes">
            <button type="button" className="btn g sm" onClick={() => aoAbrir({ inicial: c })}>
              Editar
            </button>
            <button type="button" className="btn g sm" onClick={() => aoAbrir({ inicial: c, enviar: true })}>
              Enviar
            </button>
            <button type="button" className="btn g sm" onClick={() => void eliminar(c)}>
              Eliminar
            </button>
          </span>
        )}
      />
    </div>
  )
}

function Folha({ inicial, enviar: enviarLogo, aoVoltar }: Aberta & { aoVoltar: () => void }) {
  const [r, setR] = useState<Rascunho>(inicial)
  const [aviso, setAviso] = useState('')
  const [ocupada, setOcupada] = useState(false)
  const [proximo, setProximo] = useState('')
  const vh = useContext(VHContext)
  // o que está no servidor, para não perder alterações ao voltar sem guardar
  const guardado = useRef(JSON.stringify(inicial))
  const voltar = () => {
    if (r.id && JSON.stringify(r) !== guardado.current && !window.confirm('Sair sem guardar as alterações?')) return
    aoVoltar()
  }

  // só a cotação nova fica em rascunho no navegador (as da lista guardam-se no servidor)
  useEffect(() => {
    try {
      if (!r.id) localStorage.setItem(GUARDADO, JSON.stringify(r))
    } catch {
      /* rascunho grande demais (muitas imagens): fica só no ecrã até guardar */
    }
  }, [r])
  // o número aparece logo na folha; só fica gasto quando a cotação é guardada, impressa ou enviada
  useEffect(() => {
    if (r.numero) return
    fetch('/api/admin/cotacoes/numero')
      .then((res) => res.json())
      .then((j: { numero?: string }) => setProximo(curto(j.numero ?? '')))
      .catch(() => setProximo(''))
  }, [r.numero])

  const linhas = comTotais(r.linhas)
  // foto do catálogo quando o nome é igual ao de um produto, como na calculadora
  const fotoDe = useFotosProdutos(r.linhas.map((l) => l.nome))
  const temFoto = r.linhas.some((l) => l.imagem || fotoDe(l.nome))
  // sem `imagem` (null) volta a valer a do catálogo
  const trocarImagem = (id: number, imagem: string | null) => setR((a) => ({ ...a, linhas: a.linhas.map((l) => (l.id === id ? { ...l, imagem: imagem ?? undefined } : l)) }))
  const total = somar(linhas)
  const subtotal = arredondar2(total / (1 + IVA / 100))
  const iva = arredondar2(total - subtotal)
  const adiantamento = arredondar2(total * ENCOMENDA_ADIANTAMENTO_RATE)
  const pct = Math.round(ENCOMENDA_ADIANTAMENTO_RATE * 100)

  const mudar = (campo: 'conta' | 'cliente' | 'endereco' | 'contacto' | 'nuit', v: string) => setR((a) => ({ ...a, [campo]: v }))
  const mudarLinha = (id: number, campo: 'nome' | 'descricao' | 'qtd' | 'preco', v: string) =>
    setR((a) => ({
      ...a,
      // a foto do catálogo guardada deixa de valer quando o nome muda
      linhas: a.linhas.map((l) => (l.id === id ? { ...l, [campo]: v, ...(campo === 'nome' && l.imagem?.startsWith('/api/') ? { imagem: undefined } : {}) } : l)),
    }))
  const adicionar = () => setR((a) => ({ ...a, linhas: [...a.linhas, { id: a.linhas.reduce((m, l) => Math.max(m, l.id), 0) + 1, nome: '', descricao: '', qtd: '', preco: '' }] }))
  const remover = (id: number) => setR((a) => ({ ...a, linhas: a.linhas.filter((l) => l.id !== id) }))

  /** Confere, dá o número (se ainda não tem) e guarda na lista. Devolve false se não ficou guardada. */
  async function finalizar(): Promise<boolean> {
    setAviso('')
    const cheias = linhas.filter(preenchida)
    if (!r.cliente.trim() || !cheias.length || cheias.some((l) => !l.nome.trim() || !Number.isFinite(l.total))) {
      setAviso('Preencha o nome da empresa e, em cada linha, o nome, a quantidade e o preço.')
      return false
    }
    try {
      let { numero, data, chave } = r
      const id = r.id || crypto.randomUUID()
      if (!numero) {
        chave = chave || `manual-${id}`
        const j = (await (await fetch('/api/admin/cotacoes/numero', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chave }) })).json()) as { numero?: string }
        if (!j.numero) throw new Error()
        numero = curto(j.numero)
        data = hoje()
      }
      const cotacao: Rascunho = { ...r, id, chave, numero, data, linhas: r.linhas.filter(preenchida).map((l) => ({ ...l, imagem: l.imagem || fotoDe(l.nome) || undefined })) }
      const g = (await (await fetch(API, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, cotacao }) })).json()) as { success?: boolean }
      if (!g.success) throw new Error()
      if (!r.id) localStorage.removeItem(GUARDADO)
      guardado.current = JSON.stringify(cotacao)
      flushSync(() => setR(cotacao))
      return true
    } catch {
      setAviso('Não foi possível guardar a cotação.')
      return false
    }
  }
  const tituloDoc = () => `Cotação ${document.querySelector(`#${ID_DOCUMENTO} [data-numero]`)?.textContent ?? ''} · ${r.cliente.trim()}`

  async function ocupar(accao: () => Promise<void>) {
    setOcupada(true)
    try {
      await accao()
    } finally {
      setOcupada(false)
    }
  }
  const guardar = () => ocupar(async () => void ((await finalizar()) && aoVoltar()))
  const imprimir = () =>
    ocupar(async () => {
      if (!(await finalizar())) return
      const doc = document.getElementById(ID_DOCUMENTO)
      if (doc) await imprimirFolha(copiaFinal(doc), tituloDoc())
    })
  // abre o VhostMail da conta de vendas com uma mensagem nova e a cotação em anexo; nada se envia daqui
  const enviar = () =>
    ocupar(async () => {
      if (!vh || !(await finalizar())) return
      const doc = document.getElementById(ID_DOCUMENTO)
      if (!doc) return
      try {
        const numero = doc.querySelector('[data-numero]')?.textContent ?? ''
        const b64 = await pdfDaFolha(copiaFinal(doc), doc)
        sessionStorage.setItem('vd-vhostmail-novo', JSON.stringify({ para: '', assunto: `Cotação VisualDesign Nº ${numero}`, texto: `Bom dia,\n\nSegue em anexo a cotação Nº ${numero} (${r.cliente.trim()}), em PDF.\n\nCumprimentos,\nVisualDesign`, anexo: { nome: `Cotacao-${numero}.pdf`, tipo: 'application/pdf', b64 } }))
        vh.nav('/utilizador/email/vhostmail/entrada/' + encodeURIComponent(CONTA_VENDAS))
      } catch {
        setAviso('Não foi possível preparar a cotação em PDF.')
      }
    })
  // «Enviar» na lista: abre a folha e segue logo para o e-mail
  const jaEnviou = useRef(false)
  useEffect(() => {
    if (!enviarLogo || jaEnviou.current) return
    jaEnviou.current = true
    void enviar()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div className="w-full">
      <div className="mx-auto mb-3 flex max-w-[210mm] flex-wrap items-center justify-end gap-2">
        {aviso && <p className="mr-auto text-[13px] font-semibold text-red-600">{aviso}</p>}
        <button type="button" onClick={voltar} className={`${BOTAO} ${SECUNDARIO}`}>
          <ArrowLeft className="h-4 w-4" aria-hidden />
          Voltar à lista
        </button>
        <button type="button" onClick={() => void enviar()} disabled={ocupada} className={`${BOTAO} ${SECUNDARIO}`}>
          <Mail className="h-4 w-4" aria-hidden />
          Enviar
        </button>
        <button type="button" onClick={() => void imprimir()} disabled={ocupada} className={`${BOTAO} ${SECUNDARIO}`}>
          <Printer className="h-4 w-4" aria-hidden />
          Imprimir ou guardar em PDF
        </button>
        <button type="button" onClick={() => void guardar()} disabled={ocupada} className={`${BOTAO} bg-red-600 text-white hover:bg-red-700`}>
          <Save className="h-4 w-4" aria-hidden />
          Guardar
        </button>
      </div>

      <FolhaAjustada>
        <FolhaDocumento
          id={ID_DOCUMENTO}
          titulo="COTAÇÃO"
          numero={r.numero || proximo || '______'}
          dicaNumero={r.numero ? undefined : 'Número automático, fica registado ao imprimir'}
          nome={<Texto exemplo="Nome da empresa" className="w-full" valor={r.cliente} aoMudar={(v) => mudar('cliente', v)} />}
          dados={
            <>
              <p data-linha>
                <Texto exemplo="Endereço" className="w-full" valor={r.endereco} aoMudar={(v) => mudar('endereco', v)} />
              </p>
              <p data-linha>
                Contacto: <Texto exemplo="Telefone" className="min-w-[200px]" valor={r.contacto} aoMudar={(v) => mudar('contacto', v)} />
              </p>
              <p data-linha>
                NUIT: <Texto exemplo="Número de contribuinte" className="min-w-[200px]" valor={r.nuit} aoMudar={(v) => mudar('nuit', v)} />
              </p>
            </>
          }
          totais={<TotaisDocumento linhas={[['Subtotal (sem IVA)', valor2(subtotal)], [`IVA (${IVA}%)`, valor2(iva)]]} total={['TOTAL DA FACTURA', valor2(total)]} />}
          nota={
            <>
              <p>Preços por unidade com IVA de {IVA}% incluído. Prazo de entrega: 15 dias depois da adjudicação da factura.</p>
              <p>Pagamento: {pct}% na adjudicação ({valor2(adiantamento)} MZN) e o restante na entrega.</p>
              <MeiosDePagamento
                conta={
                  <p data-linha>
                    Conta bancária nº <Texto exemplo="Número da conta" valor={r.conta} aoMudar={(v) => mudar('conta', v)} className="min-w-[14ch]" />
                  </p>
                }
              />
            </>
          }
          data={r.data || hoje()}
          rodape="Cotação válida por 10 dias contados a partir da data da recepção."
        >
          <table className="mt-4 w-full border-collapse text-left">
            <CabecalhoTabela colunas={[{ t: 'Produto' }, { t: 'Descrição', larga: true }, { t: 'Qtd.', direita: true }, { t: 'P.un.', direita: true }, { t: 'Total', direita: true }]} />
            <tbody>
              {linhas.map((l, k) => (
                <tr key={l.id} className={`group border-b border-zinc-200 align-middle ${k % 2 === 1 ? 'folha-par' : ''}`} style={k % 2 === 1 ? { backgroundColor: '#f4f4f5' } : undefined}>
                  <td data-linha className="w-px whitespace-nowrap px-2 py-2">
                    <div className="flex w-max items-center gap-2.5">
                      {l.imagem || fotoDe(l.nome) ? (
                        <Miniatura src={l.imagem || fotoDe(l.nome)} personalizada={!!l.imagem} aoTrocar={(d) => trocarImagem(l.id, d)} />
                      ) : (
                        /* sem foto: o número da linha no lugar dela (sai também no PDF); clicar troca-o pela foto. Havendo fotos noutras linhas, fica ao centro do mesmo espaço, para os nomes não desalinharem */
                        <div className={temFoto ? 'flex w-10 shrink-0 justify-center' : 'contents'}>
                          <label title="Adicionar imagem" className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-[5px] border border-dashed border-transparent text-[13px] text-zinc-600 tabular-nums transition hover:border-red-500 hover:text-red-600">
                            <span data-ordem>{k + 1}</span>
                            <input
                              type="file"
                              accept="image/*"
                              hidden
                              onChange={(e) => {
                                const ficheiro = e.target.files?.[0]
                                if (ficheiro) void reduzirImagem(ficheiro).then((d) => trocarImagem(l.id, d), () => setAviso('Não foi possível ler a imagem.'))
                                e.target.value = ''
                              }}
                            />
                          </label>
                        </div>
                      )}
                      <Texto exemplo="Nome" valor={l.nome} aoMudar={(v) => mudarLinha(l.id, 'nome', v)} className="min-w-[140px] shrink-0 font-bold leading-tight" />
                    </div>
                  </td>
                  <td className="px-2 py-2">
                    <Texto exemplo="Descrição" valor={l.descricao} aoMudar={(v) => mudarLinha(l.id, 'descricao', v)} className="w-full" />
                  </td>
                  <td className="w-px whitespace-nowrap px-2 py-2 text-right tabular-nums">
                    <Texto exemplo="Qtd." valor={l.qtd} aoMudar={(v) => mudarLinha(l.id, 'qtd', v)} className="min-w-[36px]" />
                  </td>
                  <td className="w-px whitespace-nowrap px-2 py-2 text-right tabular-nums">
                    {/* ao sair, o valor fica escrito como nas cotações: «2 088,00» */}
                    <Texto exemplo="P.un." className="min-w-[64px]" dinheiro valor={l.preco} aoMudar={(v) => mudarLinha(l.id, 'preco', v)} aoSair={(v) => Number.isFinite(lerNumero(v)) && mudarLinha(l.id, 'preco', valor2(lerNumero(v)))} />
                  </td>
                  <td className="relative w-px whitespace-nowrap px-2 py-2 text-right tabular-nums">
                    {valor2(l.total)}
                    <button type="button" data-sem-imprimir onClick={() => remover(l.id)} aria-label="Remover linha" title="Remover linha" className="absolute left-full top-1/2 inline-flex h-8 w-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-[5px] text-red-600 opacity-0 hover:bg-red-50 focus:opacity-100 group-hover:opacity-100">
                      <Trash2 className="h-4 w-4" aria-hidden />
                    </button>
                  </td>
                </tr>
              ))}
              <tr data-sem-imprimir>
                <td colSpan={5} className="px-2 py-2">
                  <button type="button" onClick={adicionar} className={`${BOTAO} border border-dashed border-zinc-300 text-zinc-600 hover:border-red-500 hover:text-red-600`}>
                    <Plus className="h-4 w-4" aria-hidden />
                    Adicionar item
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </FolhaDocumento>
      </FolhaAjustada>
    </div>
  )
}
