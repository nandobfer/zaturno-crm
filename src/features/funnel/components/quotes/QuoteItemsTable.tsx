"use client"

import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/crm/table"
import { brl } from "@/features/proposals/utils/proposal-text"
import { formatUnitPrice } from "@/features/products/price-label"
import type { QuoteDocumentItemDto } from "../../types"

/**
 * Tabela de itens dos documentos em tela (prévia da proposta e da cotação), como no PDF: cabeçalho e
 * total na cor da marca e o preço de tabela riscado quando há oferta.
 */
export function QuoteItemsTable({ itens, total }: { itens: ReadonlyArray<QuoteDocumentItemDto>; total: number }) {
    return (
        <div className="overflow-hidden rounded-md border">
            <Table>
                <TableHeader>
                    <TableRow className="bg-primary hover:bg-primary">
                        <TableHead className="h-8 text-xs text-primary-foreground">Item</TableHead>
                        <TableHead className="h-8 text-right text-xs text-primary-foreground">Qtd.</TableHead>
                        <TableHead className="h-8 text-right text-xs text-primary-foreground">Preço unit.</TableHead>
                        <TableHead className="h-8 text-right text-xs text-primary-foreground">Subtotal</TableHead>
                    </TableRow>
                </TableHeader>
                <TableBody>
                    {itens.map((item, index) => (
                        <TableRow key={`${item.descricao}-${index}`}>
                            <TableCell className="py-2 text-xs">
                                <span className="block">{item.descricao}</span>
                                {item.ofertaNome && <span className="text-[11px] text-muted-foreground">{item.ofertaNome}</span>}
                                {item.condicoes && <span className="block text-[11px] text-muted-foreground">Ou parcelado (por unidade): {item.condicoes}</span>}
                            </TableCell>
                            <TableCell className="py-2 text-right text-xs">
                                {item.quantidade.toLocaleString("pt-BR")} {item.unidade}
                            </TableCell>
                            <TableCell className="py-2 text-right text-xs">
                                {item.precoTabela !== null && item.precoTabela > item.precoUnitario && <span className="block text-[11px] text-muted-foreground line-through">{brl(item.precoTabela)}</span>}
                                {formatUnitPrice(item.precoUnitario)}
                            </TableCell>
                            <TableCell className="py-2 text-right font-mono text-xs">{brl(item.subtotal)}</TableCell>
                        </TableRow>
                    ))}
                    <TableRow className="bg-primary font-semibold text-primary-foreground hover:bg-primary">
                        <TableCell colSpan={3} className="py-2 text-xs">
                            Total
                        </TableCell>
                        <TableCell className="py-2 text-right font-mono text-xs">{brl(total)}</TableCell>
                    </TableRow>
                </TableBody>
            </Table>
        </div>
    )
}
