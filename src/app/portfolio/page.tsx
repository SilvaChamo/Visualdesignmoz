'use client'

import { useEffect, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { ArrowLeft, ArrowRight, Check, Globe, Settings } from 'lucide-react'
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
    <p className={`flex items-center gap-3 text-xs font-bold uppercase tracking-wider text-red-600 sm:text-sm ${centrado ? 'justify-center' : ''}`}>
      <span className="h-px w-8 bg-red-600" />
      {children}
      {centrado && <span className="h-px w-8 bg-red-600" />}
    </p>
  )
}

export default function PortfolioPage() {
  const [sites, setSites] = useState<Site[]>(SITES_INICIAIS)
  // o banner só mostra o site depois de a lista chegar, para não aparecer um e trocar para outro
  const [carregado, setCarregado] = useState(false)
  // imagem da dashboard escolhida em cada cartão (sem escolha: a imagem do site)
  const [escolhida, setEscolhida] = useState<Record<string, string>>({})
  // slide: imagem grande (2 colunas) + cartão do site seguinte; pára com o rato ou o teclado em cima
  const [slide, setSlide] = useState({ i: 0, antes: 0 })
  const [parado, setParado] = useState(false)
  useEffect(() => {
    let ativo = true
    fetch('/api/public/portfolio')
      .then((r) => r.json())
      .then((j: { sites?: Site[] }) => {
        if (ativo && j.sites && j.sites.length > 0) setSites(j.sites)
      })
      .catch(() => {})
      .finally(() => {
        if (ativo) setCarregado(true)
      })
    return () => {
      ativo = false
    }
  }, [])

  // duas categorias: os sites (carrossel) e o design gráfico (grelha)
  const web = sites.filter((s) => s.categoria !== DESIGN_GRAFICO)
  const design = sites.filter((s) => s.categoria === DESIGN_GRAFICO)
  const destaqueSite = web.find((s) => s.destaque && !eTrabalho(s.dominio)) || web.find((s) => !eTrabalho(s.dominio)) || SITES_INICIAIS[0]
  const noSlide = (n: number) => web[((n % web.length) + web.length) % web.length]
  const enderecoDe = (x: Site) => x.url || (eTrabalho(x.dominio) ? '' : `https://${x.dominio}`)
  const imagemGrande = (x: Site) => {
    const paineis = (x.dashboards || []).filter(Boolean)
    const inteiro = paineis.includes(escolhida[x.dominio])
    const painel = inteiro ? escolhida[x.dominio] : paineis[0]
    return (
      <>
        {captura(x, 'computador') ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={captura(x, 'computador')} alt={`Página inicial de ${x.nome}`} className="h-full w-full object-cover object-top" />
        ) : (
          <Globe size={40} className="absolute inset-0 m-auto text-zinc-400" />
        )}
        {painel && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={painel} alt={`Painel de ${x.nome}`} className={`absolute inset-y-0 right-0 h-full border-white object-cover object-left-top shadow-2xl ${inteiro ? 'w-full transition-[width] duration-700 ease-in-out' : 'w-1/2 border-l-2'}`} />
        )}
      </>
    )
  }

  const andar = (n: number) => {
    const entra = noSlide(slide.i + n).dominio
    // o que entra começa pela página inicial; o que sai fica como está
    setEscolhida(({ [entra]: _, ...resto }) => resto)
    setSlide(({ i }) => ({ i: i + n, antes: i }))
  }
  // cada site: primeiro a página inicial e, se tiver painel, o painel pelo mesmo tempo; só depois passa ao seguinte
  useEffect(() => {
    if (parado || !web.length || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const relogio = setTimeout(() => {
      const actual = noSlide(slide.i)
      const painel = (actual.dashboards || []).find(Boolean)
      if (painel && escolhida[actual.dominio] === undefined) setEscolhida((x) => ({ ...x, [actual.dominio]: painel }))
      else andar(1)
    }, escolhida[noSlide(slide.i).dominio] ? 4000 : 6000)
    return () => clearTimeout(relogio)
  }, [parado, slide, escolhida, sites]) // eslint-disable-line react-hooks/exhaustive-deps

  const passados = web.length ? ((slide.i % web.length) + web.length) % web.length : 0

  const antesDe = web.length ? ((slide.antes % web.length) + web.length) % web.length : 0

  // ao recomeçar, voltam todos à direita (nenhum fica à esquerda) e só depois o 1.º passa como activo
  const recomeca = slide.i > slide.antes && passados === 0 && antesDe === web.length - 1
  const [voltou, setVoltou] = useState(0)
  const aVoltar = recomeca && voltou !== slide.i
  useEffect(() => {
    if (!recomeca) return
    const relogio = setTimeout(() => setVoltou(slide.i), 1600)
    return () => clearTimeout(relogio)
  }, [recomeca, slide.i])

  const cartao = (s: Site, chave: string, copia: boolean, classe: string, comMiniaturas = true) => {
    const paineis = (s.dashboards || []).filter(Boolean)
    const principal = comMiniaturas && paineis.includes(escolhida[s.dominio]) ? escolhida[s.dominio] : captura(s, 'computador')
    const miniatura = comMiniaturas && paineis.length ? '' : captura(s, 'telemovel')
    const endereco = s.url || (eTrabalho(s.dominio) ? '' : `https://${s.dominio}`)
    return (
      <article key={chave} aria-hidden={copia || undefined} className={`flex flex-col overflow-hidden rounded-[8px] border border-zinc-300 bg-zinc-100 shadow-sm dark:border-zinc-700 dark:bg-zinc-900 ${classe}`}>
        <div className="relative w-full bg-zinc-100 dark:bg-zinc-900" style={{ aspectRatio: '7 / 5' }}>
          {principal ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={principal} alt={`Página inicial de ${s.nome} em computador`} loading="lazy" className="h-full w-full object-cover object-top" />
          ) : (
            <Globe size={40} className="absolute inset-0 m-auto text-zinc-400" />
          )}
          {miniatura && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={miniatura} alt="" loading="lazy" className="absolute -bottom-4 right-3 aspect-[390/844] w-[30%] rounded-[8px] border-2 border-white object-cover object-top shadow-lg" />
          )}
          {comMiniaturas && paineis.length > 0 && (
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
                                <h3 className="truncate text-lg font-extrabold leading-tight">{s.nome}</h3>
          {endereco && <a href={endereco} target="_blank" rel="noopener noreferrer" tabIndex={copia ? -1 : undefined} className="-mt-2 w-fit max-w-full truncate text-sm font-semibold leading-tight text-red-600 hover:underline">{endereco.replace(/^https?:\/\/|\/$/g, '')}</a>}
          {s.descricao && <p className="line-clamp-2 text-sm leading-[1.5] text-zinc-600 dark:text-zinc-400">{s.descricao}</p>}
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
        /* o lado direito chega primeiro ao seu sítio; o esquerdo vem depois e a imagem estica até encher o campo */
        @keyframes vd-chegar { 0% { transform: translateX(calc(100% + 20px)) scaleX(0.5); } 20% { transform: translateX(55%) scaleX(0.55); } 35% { transform: translateX(33%) scaleX(0.67); } 60% { transform: translateX(10%) scaleX(0.9); } 80% { transform: translateX(2%) scaleX(0.98); } 100% { transform: translateX(0) scaleX(1); } }
        @keyframes vd-sair { 0% { transform: translateX(0); } 20% { transform: translateX(calc(-45% - 11px)); } 35% { transform: translateX(calc(-67% - 16px)); } 60% { transform: translateX(calc(-90% - 22px)); } 80% { transform: translateX(calc(-98% - 20px)); } 100% { transform: translateX(calc(-100% - 20px)); } }
        @keyframes vd-chegar-tras { 0% { transform: translateX(calc(-100% - 20px)) scaleX(0.5); } 20% { transform: translateX(-55%) scaleX(0.55); } 35% { transform: translateX(-33%) scaleX(0.67); } 60% { transform: translateX(-10%) scaleX(0.9); } 80% { transform: translateX(-2%) scaleX(0.98); } 100% { transform: translateX(0) scaleX(1); } }
        @keyframes vd-sair-tras { 0% { transform: translateX(0); } 20% { transform: translateX(calc(45% + 11px)); } 35% { transform: translateX(calc(67% + 16px)); } 60% { transform: translateX(calc(90% + 22px)); } 80% { transform: translateX(calc(98% + 20px)); } 100% { transform: translateX(calc(100% + 20px)); } }
        @keyframes vd-por-baixo { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(28px); } }
        @keyframes vd-entrar { 0% { opacity: 0; transform: translateY(40px); } 100% { opacity: 1; transform: translateY(0px); } }
        @keyframes vd-subir { 0% { transform: translateY(100%); } 100% { transform: translateY(0); } }
        @media (prefers-reduced-motion: reduce) { .vd-anim { animation: none !important; } }
      `}</style>

      <NotchSection shape="start" first bg="bg-[#141414] [html.dark_&]:bg-[#09090b]" className="dark bg-[linear-gradient(rgba(20,20,20,0.9),rgba(20,20,20,0.9)),url('/assets/IMG-VD/istockphoto-1067358382-612x612.jpg')] bg-cover bg-center z-30 flex items-center min-h-[560px] sm:min-h-[640px] md:min-h-[760px] text-zinc-100 px-4 sm:px-6 pb-24 pt-[140px] md:pb-32 md:pt-[170px]">
        <div className="relative mx-auto grid w-full max-w-[1232px] items-center gap-12 lg:grid-cols-2">
          <div>
            <div>
              <Eixo centrado={false}>Os nossos sites são sistemas</Eixo>
            </div>
            <h1 className="mt-4 text-[clamp(1.75rem,3.2vw+1rem,2.75rem)] font-bold leading-[1.15]">
              Sites que trabalham como <span className="text-red-600">sistemas completos</span>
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
                <div className="relative overflow-hidden rounded-[8px] border border-red-600/25 bg-white shadow-2xl shadow-zinc-900/15 dark:bg-zinc-900 dark:shadow-black/50">
                  <span className="absolute inset-x-0 top-0 z-10 h-[3px] bg-red-600" />
                  <div className="flex items-center gap-1.5 border-b border-zinc-200 px-4 py-2.5 dark:border-zinc-800">
                    <span className="h-2.5 w-2.5 rounded-full bg-red-500" />
                    <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
                    <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                    <span className="ml-3 text-xs text-zinc-500 dark:text-zinc-400">{carregado && destaqueSite.dominio}</span>
                    <span className="-my-1 -mr-3 ml-auto inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-white/90 px-3 py-0.5 text-xs font-bold uppercase tracking-wider text-emerald-600 dark:bg-zinc-900/90">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.9)]" style={{ animation: 'vd-pulsar 1.8s ease-in-out infinite' }} />
                      No ar
                    </span>
                  </div>
                  <div className="relative w-full" style={{ aspectRatio: '1280 / 800' }}>
                    {carregado && <Image src={captura({ ...destaqueSite, imagem: '' }, 'computador')} unoptimized alt={`Página inicial de ${destaqueSite.nome} em computador`} fill sizes="(min-width: 1024px) 600px, 100vw" className="object-cover object-top" />}
                    <span className="absolute inset-x-0 top-0 z-10 h-0.5 bg-gradient-to-r from-transparent via-red-600 to-transparent shadow-[0_0_12px_rgba(220,38,38,0.8)]" style={{ animation: 'vd-varrer 4s linear infinite' }} />
                  </div>
                </div>

                <div className="relative -mr-2 -mt-10 ml-auto w-[38%] md:absolute md:-bottom-14 md:-right-5 md:mr-0 md:mt-0 md:w-[26%]">
                  <div className="overflow-hidden rounded-[8px] border-[6px] border-zinc-800 bg-zinc-800 shadow-2xl ring-1 ring-zinc-500/60" style={{ aspectRatio: '390 / 844' }}>
                    <div className="relative h-full w-full bg-white">
                      {carregado && <Image src={captura(destaqueSite, 'telemovel')} unoptimized alt={`Página inicial de ${destaqueSite.nome} em telemóvel`} fill sizes="(min-width: 768px) 170px, 38vw" className="object-contain" />}
                    </div>
                  </div>
                </div>

                <div className="absolute left-0 bottom-2 hidden items-center gap-2.5 rounded border border-red-600/30 bg-white/95 px-4 py-2.5 shadow-xl backdrop-blur md:flex dark:bg-zinc-900/95" style={{ animation: 'vd-flutuar 4s ease-in-out 1.5s infinite' }}>
                  <span className="flex h-7 w-7 items-center justify-center rounded bg-red-600/10">
                    <Settings size={14} className="text-red-600" />
                  </span>
                  <span className="flex flex-col">
                    <strong className="text-sm font-bold">Painel próprio</strong>
                    <span className="text-xs text-zinc-500 dark:text-zinc-400">Gestão do site</span>
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </NotchSection>

      <NotchSection shape="mid" bg="bg-white dark:bg-[#141414]" className="px-4 sm:px-6 py-16 sm:py-24">
        <div id="projectos" className="mx-auto max-w-[1232px]">
          <div className="text-center">
            <Eixo>Web design</Eixo>
            <h2 className={`mt-4 leading-tight ${TITULO_SECCAO}`}>
              Sites que <span className="text-red-600">criámos</span>
            </h2>
            <p className="mx-auto mt-4 max-w-2xl text-base leading-[1.5] text-zinc-600 dark:text-zinc-400">
              Sites em produção, incluindo os subdomínios, todos construídos e geridos pela VisualDesign como sistemas
            </p>
          </div>

          {web.length > 0 && (
            <div className="mt-12 grid gap-5 overflow-hidden md:grid-cols-3" onMouseEnter={() => setParado(true)} onMouseLeave={() => setParado(false)} onFocus={() => setParado(true)} onBlur={() => setParado(false)}>
              <div className="relative z-10 aspect-[7/5] md:col-span-2 md:aspect-auto">
                {/* todas as imagens ficam montadas (não piscam); a actual entra esticada: o lado esquerdo chega primeiro e o direito segue */}
                {web.map((x) => {
                  const recua = slide.i < slide.antes
                  const actual = noSlide(slide.i) === x
                  const sai = !actual && slide.antes !== slide.i && noSlide(slide.antes) === x
                  return (
                    <a key={x.dominio} href={enderecoDe(x) || undefined} target="_blank" rel="noopener noreferrer" aria-hidden={!actual || undefined} tabIndex={actual ? undefined : -1} className={`vd-anim absolute inset-0 ${recua ? 'origin-right' : 'origin-left'} overflow-hidden rounded-[8px] border border-zinc-300 bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 ${actual ? 'z-10' : sai ? '' : 'invisible'}`} style={slide.antes === slide.i ? undefined : actual ? { animation: recua ? 'vd-chegar-tras 0.9s linear both' : 'vd-chegar 0.9s linear both' } : sai ? { animation: recua ? 'vd-sair-tras 0.9s linear both' : 'vd-sair 0.9s linear both' } : undefined}>
                      {imagemGrande(x)}
                    </a>
                  )
                })}
                {(noSlide(slide.i).dashboards || []).some(Boolean) && (
                  <div className="absolute inset-x-2 bottom-2 z-20 flex justify-center gap-1.5">
                    {['', ...(noSlide(slide.i).dashboards || []).filter(Boolean)].map((u) => {
                      const dom = noSlide(slide.i).dominio
                      const activa = (escolhida[dom] || '') === u
                      return (
                        <button key={u} type="button" aria-label={u ? 'Ver o painel' : 'Ver a página inicial'} onClick={() => setEscolhida((x) => ({ ...x, [dom]: u }))} className={`aspect-[16/10] w-[12%] overflow-hidden rounded border-2 bg-white shadow-lg md:w-[9%] ${activa ? 'border-red-600' : 'border-white'}`}>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={u || captura(noSlide(slide.i), 'computador')} alt="" className="h-full w-full object-cover object-top" />
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>
              <div key={slide.i} className="vd-anim grid min-w-0" style={{ animation: 'vd-subir 0.6s ease-out 0.9s both' }}>
                {cartao(noSlide(slide.i + 1), noSlide(slide.i + 1).dominio, false, 'min-w-0', false)}
              </div>
            </div>
          )}

          <div className="relative mt-6 flex h-9 items-center justify-center">
            {/* um ponto por site: os por ver à direita, o activo e os vistos à esquerda; no regresso à direita vão por baixo das setas */}
            {web.map((x, j) => {
              const visto = !aVoltar && j <= passados
              const espera = aVoltar ? `${j * 0.1}s` : '0s'
              // os dois grupos encostam às setas; o que chega à esquerda empurra os outros para lhe dar lugar
              const lugar = visto ? passados - j : j - (aVoltar ? 0 : passados + 1)
              const distancia = `(44px + ${lugar} * min(16px, (50% - 54px) / ${Math.max(1, web.length - 1)}) + 5px)`
              const volta = aVoltar
              // o novo chega primeiro; só então os que já estavam à esquerda se afastam
              const empurrado = !recomeca && visto && lugar > 0 && slide.i > slide.antes
              return (
                <button key={x.dominio} type="button" data-ponto aria-label={`Ver ${x.nome}`} onClick={() => j !== passados && andar(j - passados)} className="absolute top-1/2 -ml-[5px] -mt-[5px] h-2.5 w-2.5 cursor-pointer transition-[left] after:absolute after:-inset-y-2 after:-inset-x-0.5 duration-700 ease-in-out motion-reduce:transition-none" style={{ left: `calc(50% ${visto ? '-' : '+'} ${distancia})`, transitionDelay: empurrado ? '0.5s' : espera }}>
                  <span className={`vd-anim block h-2.5 w-2.5 rounded-full ${j === passados ? 'bg-red-600' : 'bg-zinc-300 dark:bg-zinc-600'}`} style={volta ? { animation: `vd-por-baixo 0.7s ease-in-out ${espera}` } : undefined} />
                </button>
              )
            })}
            <div className="relative z-10 flex gap-2 rounded-full bg-white dark:bg-[#141414]">
              {[
                { nome: 'Anterior', Icone: ArrowLeft, ir: () => andar(-1) },
                { nome: 'Seguinte', Icone: ArrowRight, ir: () => andar(1) },
              ].map(({ nome, Icone, ir }) => (
                <button key={nome} type="button" aria-label={nome} onClick={ir} className="flex h-9 w-9 items-center justify-center rounded-full border border-zinc-300 bg-white text-zinc-700 hover:border-red-600 hover:text-red-600 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300">
                  <Icone size={16} />
                </button>
              ))}
            </div>
          </div>
        </div>
      </NotchSection>

      <NotchSection shape="mid-alt" bg="bg-zinc-200 dark:bg-[#212121]" className="px-4 sm:px-6 py-16 sm:py-24">
          {design.length > 0 && (
            <div className="mx-auto mb-16 max-w-[1232px]">
              <div className="text-center">
                <Eixo>Design gráfico</Eixo>
                <h2 className={`mt-4 leading-tight ${TITULO_SECCAO}`}>
                  Trabalhos de <span className="text-red-600">design</span>
                </h2>
              </div>
              <div className="mt-12 grid gap-6 md:grid-cols-2 lg:grid-cols-3">{design.map((s) => cartao(s, s.dominio, false, ''))}</div>
            </div>
          )}
          <div className="relative mx-auto max-w-[1232px] overflow-hidden rounded border border-zinc-200 bg-white p-8 text-center shadow-sm md:p-12 dark:border-zinc-800 dark:bg-zinc-950">
            <span className="absolute inset-x-0 top-0 h-[3px] bg-red-600" />
            <h2 className={`leading-tight ${TITULO_SECCAO}`}>
              Quer resultados <span className="text-red-600">como estes?</span>
            </h2>
            <p className="mx-auto mt-4 max-w-2xl text-base leading-[1.5] text-zinc-600 dark:text-zinc-400">
              Conte-nos o que precisa. Construímos o seu site como sistema, com painel de gestão e subdomínios no mesmo projecto
            </p>
            <Link href="/contacto" className="mt-8 inline-flex h-8 items-center gap-2 rounded bg-red-600 px-4 text-sm font-bold text-white hover:bg-red-700">
              Falar connosco <ArrowRight size={14} />
            </Link>
          </div>
      </NotchSection>

      <NotchSection shape="mid" bg="bg-white dark:bg-[#141414]" className="px-4 sm:px-6 pb-20 pt-16 sm:pt-24">
        <div className="mx-auto grid max-w-[1232px] items-start gap-12 lg:grid-cols-2">
          <div>
            <h2 className={`mt-4 leading-tight ${TITULO_SECCAO}`}>
              Queremos ver o seu <span className="text-red-600">sistema no ar</span>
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
