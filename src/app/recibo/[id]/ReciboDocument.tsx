import { metodoPagamentoLabel } from '@/lib/quotation-payment-info';
import { formatMt } from '@/lib/pricing-catalog';
import { valor2 } from '@/lib/cotacao-totais';
import { IVA_TAXA, decomporCompra } from '@/lib/iva';
import {
  CHECKOUT_ITEM_TYPE_LABELS,
  checkoutItemDetail,
  checkoutItemPeriod,
  type CheckoutItemLike,
} from '@/lib/checkout-item-labels';
import {
  CabecalhoTabela,
  DocumentEmbedFrame,
  FolhaAjustada,
  FolhaDocumento,
  LinhaTabela,
  TotaisDocumento,
} from '@/components/documents/VisualDesignDocument';

const DATE_LONG: Intl.DateTimeFormatOptions = { day: '2-digit', month: 'long', year: 'numeric' };

export type ReciboDocumentProps = {
  receiptNumber: string | null;
  issuedAt: string | null;
  cliente: {
    nome: string | null;
    empresa: string | null;
    morada: string | null;
    telefone: string | null;
    nuit?: string | null;
    email: string | null;
  };
  compra: {
    items: CheckoutItemLike[];
    totalMt: number;
    metodoPagamento: string | null;
    createdAt: string;
    paidAt: string;
  };
};

/**
 * Recibo de uma compra do carrinho — o mesmo documento oficial da Factura
 * das encomendas (/cotacao/[id]?tipo=factura): mesmo cabeçalho, tabela,
 * caixa de pagamento e selo.
 */
export function ReciboDocument({ receiptNumber, issuedAt, cliente, compra }: ReciboDocumentProps) {
  // Compras novas: IVA acrescentado ao preço das linhas; compras antigas: IVA já incluído nos preços (ver src/lib/iva.ts).
  const somaLinhas = compra.items.reduce((soma, item) => soma + (item.price ?? 0), 0);
  const iva = decomporCompra(somaLinhas, compra.totalMt);
  // Os números novos são «FR» (Factura-Recibo); os já emitidos, «RC», continuam a ser recibos.
  const tituloDocumento = receiptNumber?.startsWith('RC ') ? 'Recibo' : 'Factura-Recibo';
  const dataEmissao = new Date(issuedAt || compra.paidAt).toLocaleDateString('pt-PT', DATE_LONG);

  return (
    <DocumentEmbedFrame>
      <FolhaAjustada>
        <FolhaDocumento
          id="quote-print-area"
          titulo={tituloDocumento.toUpperCase()}
          numero={receiptNumber ?? 'a emitir'}
          sobNumero="Pago na Totalidade"
          nome={cliente.empresa || cliente.nome || cliente.email || '—'}
          dados={
            <>
              {cliente.empresa && cliente.nome && <p>Responsável: {cliente.nome}</p>}
              {cliente.nuit && <p>NUIT: {cliente.nuit}</p>}
              {cliente.morada && <p>Morada: {cliente.morada}</p>}
              {cliente.telefone && <p>Tele: {cliente.telefone}</p>}
              {cliente.email && <p>Email: {cliente.email}</p>}
            </>
          }
          totais={<TotaisDocumento linhas={[['Valor sem IVA', valor2(iva.semIvaMt)], [`IVA (${Math.round(IVA_TAXA * 100)}%)`, valor2(iva.ivaMt)]]} total={['Total pago', valor2(compra.totalMt)]} />}
          nota={
            <>
              <p>
                {iva.acrescentado
                  ? `Os preços das linhas não incluem IVA; acresce IVA à taxa de ${Math.round(IVA_TAXA * 100)}%.`
                  : `Os preços das linhas incluem IVA à taxa de ${Math.round(IVA_TAXA * 100)}%.`}
              </p>
              <p className="font-bold text-zinc-800">Pagamento confirmado</p>
              <p>
                {formatMt(compra.totalMt)} MT
                {` — ${metodoPagamentoLabel(compra.metodoPagamento)}`}
                {' — confirmado em '}{new Date(compra.paidAt).toLocaleDateString('pt-PT')}
              </p>
              <p className="font-bold text-green-700">Compra paga na totalidade.</p>
            </>
          }
          data={`${dataEmissao} · Data da compra: ${new Date(compra.createdAt).toLocaleDateString('pt-PT', DATE_LONG)}`}
          rodape={<span className="text-[11px]">VisualDESIGN Services, Lda. · Documento gerado e validado electronicamente — dispensa assinatura manuscrita.</span>}
        >
          <table className="mt-4 w-full border-collapse text-left">
            <CabecalhoTabela colunas={[{ t: 'Produto' }, { t: 'Descrição', larga: true }, { t: 'Período', direita: true }, { t: 'Total', direita: true }]} />
            <tbody>
              {compra.items.map((item, idx) => (
                <LinhaTabela key={idx} k={idx}>
                  <td className="whitespace-nowrap px-2 py-2 font-bold">{(item.type && CHECKOUT_ITEM_TYPE_LABELS[item.type]) || 'Serviço'}</td>
                  <td className="px-2 py-2">{checkoutItemDetail(item)}</td>
                  <td className="whitespace-nowrap px-2 py-2 text-right">{checkoutItemPeriod(item) ?? '—'}</td>
                  <td className="whitespace-nowrap px-2 py-2 text-right tabular-nums">{item.price != null ? valor2(item.price) : '—'}</td>
                </LinhaTabela>
              ))}
            </tbody>
          </table>
        </FolhaDocumento>
      </FolhaAjustada>
    </DocumentEmbedFrame>
  );
}
