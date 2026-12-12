'use client';

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Printer } from 'lucide-react';

/**
 * A folha única da VisualDesign (modelo aprovado pelo Silva, 12/12/2026): cotações (calculadora, site e «Cotação» do painel) e facturas
 * (encomendas, recibos e renovações) saem todas daqui. Cada página só traz os seus dados e as suas configurações.
 */
const VERMELHO = '#b00020';
const EXACTO = { WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' } as const;

export function FolhaDocumento({ id, titulo, numero, sobNumero, dicaNumero, nome, dados, children, totais, nota, data, rodape }: {
  id: string;
  titulo: string;
  numero: ReactNode;
  sobNumero?: ReactNode;
  dicaNumero?: string;
  nome: ReactNode;
  dados?: ReactNode;
  children: ReactNode;
  totais?: ReactNode;
  nota?: ReactNode;
  data: ReactNode;
  rodape?: ReactNode;
}) {
  return (
    <div id={id} className="folha-vd mx-auto flex min-h-[297mm] w-[210mm] shrink-0 flex-col border border-zinc-300 bg-white p-[12mm] text-left text-[13px] leading-snug text-zinc-800" style={{ fontFamily: 'var(--font-site), sans-serif' }}>
      <div className="flex items-center justify-between gap-6 pb-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/assets/Logo - horizontal.jpg" alt="VisualDesign" className="folha-logo-claro h-14 w-auto object-contain object-left" />
        {/* o logo de letras brancas, para o tema escuro */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/assets/Logo_horizontal_branco.png" alt="" aria-hidden className="folha-logo-escuro hidden h-14 w-auto object-contain object-left" />
        <div className="text-right text-[12px] leading-snug text-zinc-600">
          <p>Av. Karl Marx, nº 177, Maputo, Moçambique</p>
          <p>Mobile: +258 83 44 70 073 · WhatsApp: +258 82 52 88 318</p>
          <p>vendas@visualdesignmoz.com</p>
          <p>NUIT: 400597243</p>
        </div>
      </div>
      <div aria-hidden style={{ height: 12, backgroundColor: VERMELHO, clipPath: 'polygon(0 0, 38% 0, calc(38% + 11px) 11px, 100% 11px, 100% 12px, calc(38% + 10.59px) 12px, calc(38% - 0.41px) 1px, 0 1px)', ...EXACTO }} />

      <div className="flex gap-2" style={{ marginTop: 14 }}>
        <div className="min-w-0 flex-1 pr-3">
          <p className="text-zinc-600">Cliente</p>
          <p className="text-xl font-extrabold text-zinc-900">{nome}</p>
          <div className="text-[12px] text-zinc-600">{dados}</div>
        </div>
        <div className="relative shrink-0 self-center px-6 py-2 text-center">
          {/* à esquerda do título: uma linha fina cinzenta, bem visível, e por cima dela um traço curto e grosso */}
          <span aria-hidden className="folha-linha" style={{ position: 'absolute', left: 1, top: 0, bottom: 0, width: 1, backgroundColor: '#a1a1aa', ...EXACTO }} />
          <span aria-hidden className="folha-traco" style={{ position: 'absolute', left: 0, top: 9, bottom: 9, width: 3, backgroundColor: '#a1a1aa', ...EXACTO }} />
          <p className="text-xl font-extrabold tracking-wide text-zinc-900">{titulo}</p>
          <p className="mt-1 text-zinc-600" style={{ fontSize: 15 }} title={dicaNumero}>
            Nº <span data-numero>{numero}</span>
          </p>
          {sobNumero && <p className="text-[12px] font-bold text-red-600">{sobNumero}</p>}
        </div>
      </div>

      {children}

      <div className="mt-auto pt-4">
        {totais}
        {nota && (
          <div className="folha-faixa mt-4" style={{ background: '#f4f4f5', marginLeft: '-12mm', marginRight: '-12mm', padding: '12px 12mm', borderBottom: '1px solid #d4d4d8', ...EXACTO }}>
            <p className="text-lg font-extrabold text-zinc-900">Nota de pagamento</p>
            <div className="mt-1 text-zinc-600">{nota}</div>
          </div>
        )}
        <div className="mt-3 flex items-start justify-between gap-4 text-zinc-600">
          <span>
            <span className="font-bold">Data:</span> {data}
          </span>
          <span className="text-right">{rodape}</span>
        </div>
      </div>
    </div>
  );
}

/** Os canais de pagamento que as cotações levam na «Nota de pagamento». */
export const CONTA_BANCARIA = '634804817101';

/** `conta`: a linha da conta bancária quando a página a deixa escrever; sem isto sai o número da empresa. */
export function MeiosDePagamento({ conta }: { conta?: ReactNode }) {
  return (
    <>
      <p>Adiantamento via M-Pesa: +258 85 73 96 739 · e-Mola: +258 87 75 75 288.</p>
      {conta ?? <p>Conta bancária nº {CONTA_BANCARIA}.</p>}
    </>
  );
}

/** Cabeçalho vermelho da tabela; as colunas são de cada página. `direita` alinha os números, `larga` é a coluna que estica. */
export function CabecalhoTabela({ colunas }: { colunas: { t: string; direita?: boolean; larga?: boolean }[] }) {
  return (
    <thead>
      <tr style={{ backgroundColor: VERMELHO, ...EXACTO }} className="text-[15px] text-white">
        {colunas.map((c) => (
          <th key={c.t} className={`px-2 py-2 font-bold ${c.larga ? '' : 'w-px whitespace-nowrap'} ${c.direita ? 'text-right' : 'text-left'}`}>
            {c.t}
          </th>
        ))}
      </tr>
    </thead>
  );
}

/** Linha da tabela, com o fundo intercalado. */
export function LinhaTabela({ k, children }: { k: number; children: ReactNode }) {
  return (
    <tr className={`group border-b border-zinc-200 align-middle ${k % 2 === 1 ? 'folha-par' : ''}`} style={k % 2 === 1 ? { backgroundColor: '#f4f4f5', ...EXACTO } : undefined}>
      {children}
    </tr>
  );
}

/** Subtotal, IVA e total (já calculados e escritos por cada página); `extra` é a linha «Valor desta factura». */
export function TotaisDocumento({ linhas, total, extra }: { linhas: [string, ReactNode][]; total: [string, ReactNode]; extra?: [string, ReactNode] }) {
  return (
    <table className="w-full border-collapse text-left">
      <tbody>
        {linhas.map(([rotulo, valor]) => (
          <tr key={rotulo} className="border-b border-zinc-200">
            <td className="px-3 py-2 text-right font-bold">{rotulo}</td>
            <td className="w-px whitespace-nowrap px-2 py-2 text-right font-bold tabular-nums">{valor}</td>
          </tr>
        ))}
        <tr>
          <td className="px-3 py-3 text-right text-[15px] font-extrabold text-zinc-900">{total[0]}</td>
          <td className="folha-total w-px whitespace-nowrap px-2 py-3 text-right text-[15px] font-extrabold tabular-nums" style={{ color: VERMELHO }}>{total[1]}</td>
        </tr>
        {extra && (
          <tr className="border-t border-zinc-200">
            <td className="px-3 py-2 text-right font-bold text-red-600">{extra[0]}</td>
            <td className="w-px whitespace-nowrap px-2 py-2 text-right font-bold tabular-nums text-red-600">{extra[1]}</td>
          </tr>
        )}
      </tbody>
    </table>
  );
}

/** A folha A4 encolhe à largura disponível (telemóvel, janelas embutidas). */
export function FolhaAjustada({ children }: { children: ReactNode }) {
  const caixa = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  useEffect(() => {
    const el = caixa.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setZoom(Math.min(1, el.clientWidth / 794) || 1));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={caixa} className="w-full">
      <div className="folha-ajustada" style={{ zoom } as CSSProperties}>{children}</div>
    </div>
  );
}

/**
 * Imprime só a folha, num quadro escondido da própria página. `copia` é um clone da folha (já sem campos de edição);
 * o `titulo` é o nome que o PDF guardado leva.
 */
export async function imprimirFolha(copia: HTMLElement, titulo: string) {
  const quadro = document.createElement('iframe');
  quadro.setAttribute('aria-hidden', 'true');
  quadro.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  quadro.srcdoc = '<!doctype html><meta charset="utf-8">';
  const aberto = new Promise<void>((ok) => {
    quadro.onload = () => ok();
  });
  document.body.appendChild(quadro);
  await aberto;
  const janela = quadro.contentWindow!;
  const d = quadro.contentDocument!;
  d.title = titulo;
  d.documentElement.className = document.documentElement.className.replace(/\bdark\b/, '');
  const base = d.createElement('base');
  base.href = `${window.location.origin}/`;
  d.head.appendChild(base);
  document.querySelectorAll('link[rel="stylesheet"], style').forEach((n) => d.head.appendChild(d.importNode(n, true)));
  const folha = d.createElement('style');
  // o CSS global de impressão esconde tudo menos #quote-print-area: aqui só existe a folha, que tem de se ver e correr normalmente
  folha.textContent = `@page{size:A4;margin:12mm 0}html,body{background:#fff!important;margin:0;padding:0}body *{visibility:visible!important}#${copia.id}{position:static!important;width:auto!important;min-width:0!important;max-width:none!important;border:0!important;box-shadow:none!important;padding:0 12mm!important;min-height:272mm!important}#${copia.id} .cot-escrever{min-width:0!important;width:auto!important}`;
  d.head.appendChild(folha);
  copia.querySelectorAll('[data-sem-imprimir]').forEach((n) => n.remove());
  d.body.appendChild(d.importNode(copia, true));
  // espera pelos estilos e pelas imagens (no máximo 4 s)
  await Promise.race([
    Promise.all([
      ...Array.from(d.querySelectorAll('link[rel="stylesheet"]')).map(
        (l) =>
          new Promise<void>((ok) => {
            l.addEventListener('load', () => ok());
            l.addEventListener('error', () => ok());
          }),
      ),
      ...Array.from(d.images).map((i) => i.decode().catch(() => undefined)),
    ]),
    new Promise((ok) => window.setTimeout(ok, 4000)),
  ]);
  // o nome do PDF guardado é o título da página que manda imprimir: põe-se o da folha e repõe-se depois
  const anterior = document.title;
  document.title = titulo;
  const repor = () => {
    document.title = anterior;
    quadro.remove();
    window.removeEventListener('afterprint', repor);
  };
  janela.addEventListener('afterprint', repor, { once: true });
  window.addEventListener('afterprint', repor, { once: true });
  janela.focus();
  janela.print();
}

/** Imprime a folha que está no ecrã com este id. */
export function imprimirPorId(id: string, titulo: string) {
  const doc = document.getElementById(id);
  if (doc) void imprimirFolha(doc.cloneNode(true) as HTMLElement, titulo);
}

/** Modo embutido (popup/iframe): sem o cabeçalho do site, só a barra de acções e o documento. */
export function DocumentEmbedFrame({ actions, children }: { actions?: ReactNode; children: ReactNode }) {
  return (
    <div className="bg-white">
      <div className="max-w-4xl mx-auto px-4 py-4">
        <div className="flex justify-end gap-3 mb-3 no-print">
          <button
            type="button"
            onClick={() => imprimirPorId('quote-print-area', document.title)}
            className="inline-flex items-center gap-2 bg-zinc-900 text-white font-bold px-5 py-2.5 rounded-md text-sm hover:opacity-90 transition-opacity"
          >
            <Printer className="w-4 h-4" />
            <span>Descarregar PDF</span>
          </button>
          {actions}
        </div>
        {children}
      </div>
    </div>
  );
}

/** Abre um documento num popup centrado — o mesmo usado na Contabilidade ("Ver factura"). */
export function openDocumentWindow(url: string, name: string) {
  const w = 900;
  const h = 1000;
  const left = window.screenX + Math.max(0, (window.outerWidth - w) / 2);
  const top = window.screenY + Math.max(0, (window.outerHeight - h) / 2);
  window.open(url, name, `width=${w},height=${h},left=${left},top=${top},resizable=yes,scrollbars=yes`);
}
