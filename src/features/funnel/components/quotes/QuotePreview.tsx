"use client"

import { Card } from "@/components/ui/card"
import { StatusBadge } from "@/components/crm/status-badge"
import { brl } from "@/features/proposals/utils/proposal-text"
import { QUOTE_FOOTER } from "../../constants"
import type { QuotePreviewDto } from "../../types"
import { QuoteItemsTable } from "./QuoteItemsTable"

interface QuotePreviewProps {
    quote: QuotePreviewDto
    /** Selo no canto (ex.: "Simulação"). */
    selo?: string
}

/**
 * A cotação em tela, com o mesmo conteúdo e a mesma ordem do PDF (`QuoteDocument`): empresa e filial
 * da venda, código e data, cliente e contato, itens com o preço de tabela riscado, total, economia,
 * validade, observação e o rodapé com o vendedor. As cores vêm do tema da empresa.
 */
export function QuotePreview({ quote, selo }: QuotePreviewProps) {
    const vendedorLinha = [quote.vendedor.nome, quote.vendedor.telefone, quote.vendedor.email].filter(Boolean).join(" · ")
    return (
        <Card className="overflow-hidden" aria-label="Prévia da cotação">
            <div className="space-y-3 p-4 text-sm">
                <div className="flex items-start justify-between gap-3 border-b-2 border-primary pb-2">
                    <div className="min-w-0">
                        {quote.logoUrl && (
                            // eslint-disable-next-line @next/next/no-img-element -- URL assinada do storage, sem domínio fixo para o next/image
                            <img src={quote.logoUrl} alt="" className="mb-1.5 h-10 w-auto max-w-[180px] object-contain object-left" />
                        )}
                        <p className="font-semibold">{quote.empresaNome}</p>
                        {quote.filialNome && <p className="text-xs text-muted-foreground">{quote.precosUf ? `Venda por ${quote.filialNome} · preços de ${quote.precosUf}` : quote.filialNome}</p>}
                    </div>
                    <div className="shrink-0 text-right">
                        <p className="text-lg font-bold text-primary">Cotação</p>
                        <p className="font-mono text-xs font-semibold">{quote.codigo}</p>
                        <p className="text-[11px] text-muted-foreground">Gerada em {quote.geradaEm}</p>
                        {selo && (
                            <StatusBadge tone="info" className="mt-1">
                                {selo}
                            </StatusBadge>
                        )}
                    </div>
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                    <div className="rounded-md border p-2">
                        <p className="text-[10px] uppercase text-muted-foreground">Cliente</p>
                        <p className="font-semibold">{quote.clienteNome || "—"}</p>
                        {quote.clienteDocumento && <p className="text-xs text-muted-foreground">{quote.clienteDocumento}</p>}
                    </div>
                    <div className="rounded-md border p-2">
                        <p className="text-[10px] uppercase text-muted-foreground">Para</p>
                        <p className="font-semibold">{quote.contatoNome || "—"}</p>
                    </div>
                </div>
                <QuoteItemsTable itens={quote.itens} total={quote.total} />
                {quote.economia > 0.009 && <p className="text-right text-xs text-muted-foreground">Economia com ofertas: {brl(quote.economia)}</p>}
                {quote.validade && <p className="font-semibold">{quote.validade}</p>}
                {quote.observacao && (
                    <div className="border-l-[3px] border-primary py-1 pl-2">
                        <p className="text-[10px] uppercase text-muted-foreground">Observação</p>
                        <p>{quote.observacao}</p>
                    </div>
                )}
                <div className="space-y-0.5 border-t pt-2 text-[11px] text-muted-foreground">
                    <p>{QUOTE_FOOTER}</p>
                    <p>{vendedorLinha ? `${vendedorLinha} · ${quote.empresaNome}` : quote.empresaNome}</p>
                </div>
            </div>
        </Card>
    )
}
