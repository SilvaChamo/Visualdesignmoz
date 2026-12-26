'use client'

import { useEffect, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { ArrowLeft, ArrowRight, Check, Globe, Layers, Settings } from 'lucide-react'
import { NotchSection } from '@/components/home/NotchSection'
import { ContactFormComponent } from '@/components/forms/ContactForm'
import { DESIGN_GRAFICO, eTrabalho } from '@/lib/portfolio-dono'

type Site = { dominio: string; nome: string; categoria: string; descricao: string; url: string; destaque?: boolean; imagem?: string; dashboards?: string[] }

const SITES_INICIAIS: Site[] = [
  { dominio: 'ammoplay.visualdesignmoz.com', nome: 'Ammoplay', categoria: '', descricao: '', url: '' },
  { dominio: 'esj.visualdesignmoz.com', nome: 'ESJ', categoria: '', descricao: '', url: '' },
  { dominio: 'gabinfo.visualdesignmoz.com', nome: 'Gabinfo', categoria: '', descricao: '', url: '' },
  { dominio: 'revistaterra.visualdesignmoz.com', nome: 'Revista Terra', categoria: '', descricao: '', url: '' },
]

const PASSOS = ['Análise da sua necessidade', 'Proposta com prazo e investimento', 'Painel para gerir o site', 'Subdomínios no mesmo projecto', 'Suporte depois da entrega']

/** Imagem de um site: a carregada no painel; senão a captura do site que está online */
function captura(s: Site, tipo: 'computador' | 'telemovel') {
  if (tipo === 'computador' && s.imagem) return s.imagem
  if (eTrabalho(s.dominio)) return ''
  return `/api/public/portfolio/captura?d=${s.dominio}&t=${tipo}`
}

const TITULO_SECCAO = 'text-2xl font-extrabold sm:text-3xl md:text-4xl'

function Eixo({ children, centrado = true }: { children: React.ReactNode; centrado?: boolean }) {
  return (
    <p className={`flex items-center gap-3 text-xs font-bold uppercase tracking-wider text-red-600 sm:text-sm dark:text-red-500 ${centrado ? 'justify-center' : ''}`}>
      <span className="h-px w-8 bg-red-600 dark:bg-red-500" />
      {children}
      {centrado && <span className="h-px w-8 bg-red-600 dark:bg-red-500" />}
    </p>
  )
}

export default function PortfolioPage() {
  const [sites, setSites] = useState<Site[]>(SITES_INICIAIS)
  // imagem da dashboard escolhida em cada cartão (sem escolha: a imagem do site)
  const [escolhida, setEscolhida] = useState<Record<string, string>>({})
  // carrossel: avança um cartão de cada vez; pára com o rato ou o teclado em cima
  const [passo, setPasso] = useState(0)
  const [comTransicao, setComTransicao] = useState(true)
  const [parado, setParado] = useState(false)
  useEffect(() => {
    if (parado || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const relogio = setInterval(() => {
      setComTransicao(true)
      setPasso((p) => p + 1)
    }, 3500)
    return () => clearInterval(relogio)
  }, [parado])

  useEffect(() => {
    let ativo = true
    fetch('/api/public/portfolio')
      .then((r) => r.json())
      .then((j: { sites?: Site[] }) => {
        if (ativo && j.sites && j.sites.length > 0) setSites(j.sites)
      })
      .catch(() => {})
    return () => {
      ativo = false
    }
  }, [])

  // duas categorias: os sites (carrossel) e o design gráfico (grelha)
  const web = sites.filter((s) => s.categoria !== DESIGN_GRAFICO)
  const design = sites.filter((s) => s.categoria === DESIGN_GRAFICO)
  const destaqueSite = web.find((s) => s.destaque && !eTrabalho(s.dominio)) || web.find((s) => !eTrabalho(s.dominio)) || SITES_INICIAIS[0]
  // cada metade da fita tem pelo menos 4 cartões, para encher o ecrã; a segunda é igual à primeira (volta sem salto)
  const metade = Array.from({ length: Math.ceil(4 / Math.max(1, web.length)) }, () => web).flat()

  const anterior = () => {
    if (passo > 0) {
      setComTransicao(true)
      setPasso(passo - 1)
      return
    }
    // no princípio: salta sem se ver para a cópia e recua daí
    setComTransicao(false)
    setPasso(metade.length)
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        setComTransicao(true)
        setPasso(metade.length - 1)
      }),
    )
  }
  const seguinte = () => {
    setComTransicao(true)
    setPasso((p) => (p >= metade.length ? 1 : p + 1))
  }

  const cartao = (s: Site, chave: string, copia: boolean, classe: string) => {
    const paineis = (s.dashboards || []).filter(Boolean)
    const principal = paineis.includes(escolhida[s.dominio]) ? escolhida[s.dominio] : captura(s, 'computador')
    const miniatura = paineis.length ? '' : captura(s, 'telemovel')
    const endereco = s.url || (eTrabalho(s.dominio) ? '' : `https://${s.dominio}`)
    return (
      <article key={chave} aria-hidden={copia || undefined} className={`flex flex-col overflow-hidden rounded bg-white shadow-sm dark:bg-zinc-950 ${classe}`}>
        <div className="relative w-full overflow-hidden bg-zinc-100 dark:bg-zinc-900" style={{ aspectRatio: '16 / 10' }}>
          {principal ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={principal} alt={`Página inicial de ${s.nome} em computador`} loading="lazy" className="h-full w-full object-cover object-top" />
          ) : (
            <Globe size={40} className="absolute inset-0 m-auto text-zinc-400" />
          )}
          {miniatura && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={miniatura} alt="" loading="lazy" className="absolute bottom-3 right-3 aspect-[390/844] w-[18%] rounded border-2 border-white object-cover object-top shadow-lg" />
          )}
          {paineis.length > 0 && (
            <div className="absolute inset-x-2 bottom-2 flex justify-center gap-1.5">
              {[captura(s, 'computador'), ...paineis].filter(Boolean).map((u, k) => (
                <button key={u} type="button" aria-label="Ver esta imagem" tabIndex={copia ? -1 : undefined} onClick={() => setEscolhida((x) => ({ ...x, [s.dominio]: u }))} className={`aspect-[16/10] w-[15%] overflow-hidden rounded border-2 shadow-lg ${u === principal ? 'border-red-600' : 'border-white'}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={u} alt="" loading="lazy" className="h-full w-full object-cover object-top" />
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="flex flex-1 flex-col gap-2 p-5">
                                <h3 className="truncate text-lg font-extrabold">{s.nome}</h3>
          {s.descricao && <p className="line-clamp-2 text-sm leading-[1.5] text-zinc-600 dark:text-zinc-400">{s.descricao}</p>}
          {!eTrabalho(s.dominio) && <p className="truncate text-xs leading-[1.5] text-zinc-500">{s.dominio}</p>}
          {endereco && (
            <a href={endereco} target="_blank" rel="noopener noreferrer" tabIndex={copia ? -1 : undefined} className="mt-auto inline-flex h-8 w-fit items-center gap-2 rounded bg-red-600 px-4 text-sm font-semibold text-white hover:bg-red-700">
              Ver projecto <ArrowRight size={13} />
            </a>
          )}
        </div>
      </article>
    )
  }

  return (
    <div className="min-h-screen bg-white text-zinc-900 dark:bg-[#09090b] dark:text-zinc-100">
      <style>{`
        @keyframes vd-flutuar { 0%, 100% { transform: translateY(0px); } 50% { transform: translateY(-15px); } }
        @keyframes vd-varrer { 0% { top: 0%; opacity: 0; } 10% { opacity: 1; } 90% { opacity: 1; } 100% { top: 100%; opacity: 0; } }
        @keyframes vd-pulsar { 0%, 100% { opacity: 0.4; transform: scale(1); } 50% { opacity: 0.9; transform: scale(1.15); } }
        @media (prefers-reduced-motion: reduce) { .vd-faixa { overflow-x: auto; } }
        @keyframes vd-entrar { 0% { opacity: 0; transform: translateY(40px); } 100% { opacity: 1; transform: translateY(0px); } }
        @media (prefers-reduced-motion: reduce) { .vd-anim { animation: none !important; } }
      `}</style>

      <NotchSection shape="start" first bg="bg-zinc-50 dark:bg-[#09090b]" className="z-30 px-6 pb-24 pt-[140px] md:pb-32 md:pt-[170px]">
        <div className="relative mx-auto grid max-w-7xl items-center gap-12 lg:grid-cols-2">
          <div>
            <span className="inline-flex items-center rounded-full border border-red-600/30 bg-red-600/5 px-4 py-1.5 text-xs font-semibold text-red-600 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-400">
              Agência de web design e sistemas em Moçambique
            </span>
            <div className="mt-6">
              <Eixo centrado={false}>Os nossos sites são sistemas</Eixo>
            </div>
            <h1 className="mt-4 text-[clamp(1.75rem,3.2vw+1rem,2.75rem)] font-bold leading-[1.15]">
              Sites que trabalham como <span className="text-red-600 dark:text-red-500">sistemas completos</span>
            </h1>
            <p className="mt-5 max-w-xl text-base leading-[1.5] text-zinc-600 dark:text-zinc-400">
              Cada site que criamos tem painel de gestão, subdomínios, e-mail e dados organizados. Veja os projectos que já estão no ar e as vantagens de trabalhar com um sistema
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <a href="#projectos" className="inline-flex h-8 items-center gap-2 rounded bg-red-600 px-4 text-sm font-semibold text-white hover:bg-red-700">
                Ver os projectos <ArrowRight size={14} />
              </a>
              <Link href="/contacto" className="inline-flex h-8 items-center rounded border border-zinc-300 px-4 text-sm font-semibold text-zinc-800 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-900">
                Falar connosco
              </Link>
            </div>
          </div>

          <div className="relative mx-auto w-full max-w-[640px] lg:mx-0">
            <div>
              <div className="vd-anim relative" style={{ animation: 'vd-entrar 0.8s ease-out both, vd-flutuar 6s ease-in-out 0.8s infinite' }}>
                <div className="relative overflow-hidden rounded border border-red-600/25 bg-white shadow-2xl shadow-zinc-900/15 dark:border-red-500/25 dark:bg-zinc-900 dark:shadow-black/50">
                  <span className="absolute inset-x-0 top-0 z-10 h-[3px] bg-red-600" />
                  <div className="flex items-center gap-1.5 border-b border-zinc-200 px-4 py-2.5 dark:border-zinc-800">
                    <span className="h-2.5 w-2.5 rounded-full bg-red-500" />
                    <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
                    <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                    <span className="ml-3 text-xs text-zinc-500 dark:text-zinc-400">{destaqueSite.dominio}</span>
                  </div>
                  <div className="relative w-full" style={{ aspectRatio: '1280 / 800' }}>
                    <Image src={captura({ ...destaqueSite, imagem: '' }, 'computador')} unoptimized alt={`Página inicial de ${destaqueSite.nome} em computador`} fill sizes="(min-width: 1024px) 600px, 100vw" className="object-contain" />
                    <span className="absolute inset-x-0 top-0 z-10 h-0.5 bg-gradient-to-r from-transparent via-red-600 to-transparent shadow-[0_0_12px_rgba(220,38,38,0.8)]" style={{ animation: 'vd-varrer 4s linear infinite' }} />
                    <span className="absolute left-3 top-3 z-10 inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-white/90 px-3 py-1 text-xs font-bold uppercase tracking-wider text-emerald-600 backdrop-blur dark:bg-zinc-900/90">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.9)]" style={{ animation: 'vd-pulsar 1.8s ease-in-out infinite' }} />
                      No ar
                    </span>
                  </div>
                </div>

                <div className="relative ml-auto mt-4 w-[38%] md:absolute md:-bottom-6 md:-right-6 md:mt-0 md:w-[26%]">
                  <div className="overflow-hidden rounded border-[6px] border-zinc-800 bg-zinc-800 shadow-2xl" style={{ aspectRatio: '390 / 844' }}>
                    <div className="relative h-full w-full bg-white">
                      <Image src={captura(destaqueSite, 'telemovel')} unoptimized alt={`Página inicial de ${destaqueSite.nome} em telemóvel`} fill sizes="(min-width: 768px) 170px, 38vw" className="object-contain" />
                    </div>
                  </div>
                </div>

                <div className="absolute -right-4 top-16 hidden items-center gap-2.5 rounded border border-red-600/30 bg-white/95 px-4 py-2.5 shadow-xl backdrop-blur md:flex dark:bg-zinc-900/95" style={{ animation: 'vd-flutuar 4s ease-in-out infinite' }}>
                  <span className="flex h-7 w-7 items-center justify-center rounded bg-red-600/10">
                    <Settings size={14} className="text-red-600" />
                  </span>
                  <span className="flex flex-col">
                    <strong className="text-sm font-bold">Painel próprio</strong>
                    <span className="text-xs text-zinc-500 dark:text-zinc-400">Gestão do site</span>
                  </span>
                </div>
                <div className="absolute -left-6 bottom-20 hidden items-center gap-2.5 rounded border border-red-600/30 bg-white/95 px-4 py-2.5 shadow-xl backdrop-blur md:flex dark:bg-zinc-900/95" style={{ animation: 'vd-flutuar 4s ease-in-out 1.5s infinite' }}>
                  <span className="flex h-7 w-7 items-center justify-center rounded bg-red-600/10">
                    <Layers size={14} className="text-red-600" />
                  </span>
                  <span className="flex flex-col">
                    <strong className="text-sm font-bold">Subdomínios</strong>
                    <span className="text-xs text-zinc-500 dark:text-zinc-400">No mesmo projecto</span>
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </NotchSection>

      <NotchSection shape="mid-alt" bg="bg-white dark:bg-[#141414]" className="px-6 py-16 sm:py-24">
        <div id="projectos" className="mx-auto max-w-7xl">
          <div className="text-center">
            <Eixo>Web design</Eixo>
            <h2 className={`mt-4 leading-tight ${TITULO_SECCAO}`}>
              Sites que <span className="text-red-600 dark:text-red-500">criámos</span>
            </h2>
            <p className="mx-auto mt-4 max-w-2xl text-base leading-[1.5] text-zinc-600 dark:text-zinc-400">
              Sites em produção, incluindo os subdomínios, todos construídos e geridos pela VisualDesign como sistemas
            </p>
          </div>

          <div className="vd-faixa mt-12 overflow-hidden [--passo:calc(100%+24px)] sm:[--passo:calc((100%+24px)/2)] lg:[--passo:calc((100%+24px)/3)]" onMouseEnter={() => setParado(true)} onMouseLeave={() => setParado(false)} onFocus={() => setParado(true)} onBlur={() => setParado(false)}>
            <div
              className="vd-fita flex w-full"
              style={{ transform: `translateX(calc(${-Math.min(passo, metade.length)} * var(--passo)))`, transition: comTransicao ? 'transform 500ms ease' : 'none' }}
              onTransitionEnd={(e) => {
                // chegado à cópia, volta ao princípio sem se ver
                if (e.target === e.currentTarget && passo >= metade.length) {
                  setComTransicao(false)
                  setPasso(0)
                }
              }}
            >
              {[...metade, ...metade].map((s, i) => cartao(s, s.dominio + i, i >= web.length, 'mr-6 w-full shrink-0 sm:w-[calc((100%-24px)/2)] lg:w-[calc((100%-48px)/3)]'))}
            </div>
          </div>

          <div className="mt-6 flex justify-center gap-2">
            {[
              { nome: 'Anterior', Icone: ArrowLeft, ir: anterior },
              { nome: 'Seguinte', Icone: ArrowRight, ir: seguinte },
            ].map(({ nome, Icone, ir }) => (
              <button key={nome} type="button" aria-label={nome} onClick={ir} className="flex h-8 w-8 items-center justify-center rounded-full border border-zinc-300 bg-white text-zinc-700 hover:border-red-600 hover:text-red-600 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300">
                <Icone size={14} />
              </button>
            ))}
          </div>
        </div>
      </NotchSection>

      {design.length > 0 && (
        <NotchSection shape="mid" bg="bg-zinc-200 dark:bg-[#212121]" className="px-6 py-16 sm:py-24">
          <div className="mx-auto max-w-7xl">
            <div className="text-center">
              <Eixo>Design gráfico</Eixo>
              <h2 className={`mt-4 leading-tight ${TITULO_SECCAO}`}>
                Trabalhos de <span className="text-red-600 dark:text-red-500">design</span>
              </h2>
            </div>
            <div className="mt-12 grid gap-6 md:grid-cols-2 lg:grid-cols-3">{design.map((s) => cartao(s, s.dominio, false, ''))}</div>
          </div>
        </NotchSection>
      )}

      <NotchSection shape={design.length ? 'mid-alt' : 'mid'} bg={design.length ? 'bg-white dark:bg-[#141414]' : 'bg-zinc-200 dark:bg-[#212121]'} className="px-6 py-16 sm:py-24">
          <div className="relative mx-auto max-w-7xl overflow-hidden rounded border border-zinc-200 bg-white p-8 text-center shadow-sm md:p-12 dark:border-zinc-800 dark:bg-zinc-950">
            <span className="absolute inset-x-0 top-0 h-[3px] bg-red-600" />
            <h2 className={`leading-tight ${TITULO_SECCAO}`}>
              Quer resultados <span className="text-red-600 dark:text-red-500">como estes?</span>
            </h2>
            <p className="mx-auto mt-4 max-w-2xl text-base leading-[1.5] text-zinc-600 dark:text-zinc-400">
              Conte-nos o que precisa. Construímos o seu site como sistema, com painel de gestão e subdomínios no mesmo projecto
            </p>
            <Link href="/contacto" className="mt-8 inline-flex h-8 items-center gap-2 rounded bg-red-600 px-4 text-sm font-bold text-white hover:bg-red-700">
              Falar connosco <ArrowRight size={14} />
            </Link>
          </div>
      </NotchSection>

      <NotchSection shape={design.length ? 'mid' : 'end'} bg={design.length ? 'bg-zinc-200 dark:bg-[#212121]' : 'bg-white dark:bg-[#141414]'} className="px-6 pb-20 pt-16 sm:pt-24">
        <div className="mx-auto grid max-w-7xl items-start gap-12 lg:grid-cols-2">
          <div>
            <h2 className={`mt-4 leading-tight ${TITULO_SECCAO}`}>
              Queremos ver o seu <span className="text-red-600 dark:text-red-500">sistema no ar</span>
            </h2>
            <p className="mt-5 max-w-xl text-base leading-[1.5] text-zinc-600 dark:text-zinc-400">
              Conte-nos o que precisa. Apresentamos uma proposta com prazo e investimento
            </p>
            <ul className="mt-8 space-y-3">
              {PASSOS.map((p) => (
                <li key={p} className="flex items-center gap-3 text-sm">
                  <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-red-600 text-white">
                    <Check size={12} />
                  </span>
                  {p}
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded border border-zinc-200 bg-white p-6 shadow-xl dark:border-zinc-800 dark:bg-zinc-900 md:p-8">
            <h3 className="text-lg font-extrabold">Peça a sua proposta</h3>
            <p className="mb-6 mt-2 text-sm leading-[1.5] text-zinc-500 dark:text-zinc-400">Conte-nos o que precisa e conversamos sobre o seu projecto</p>
            <ContactFormComponent hideServiceSelect />
          </div>
        </div>
      </NotchSection>
    </div>
  )
}
