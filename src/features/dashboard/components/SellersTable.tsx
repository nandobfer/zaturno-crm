"use client"

import { useMemo } from "react"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/crm/table"
import { formatValue } from "../utils/format"
import type { TeamDto } from "../types"

/** Tabela por vendedor com filial, em ordem alfabética e sem ranking (FR-066). */
export function SellersTable({ sellers }: { sellers: TeamDto["vendedores"] }) {
    const sorted = useMemo(() => [...sellers].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")), [sellers])
    if (sorted.length === 0) return <p className="py-4 text-center text-xs text-muted-foreground">Nenhum vendedor nas filiais do seu escopo.</p>
    return (
        <div className="overflow-x-auto">
            <Table>
                <TableHeader>
                    <TableRow>
                        <TableHead>Vendedor</TableHead>
                        <TableHead>Filial</TableHead>
                        <TableHead className="text-right">Conversas</TableHead>
                        <TableHead className="text-right">Aguardando</TableHead>
                        <TableHead className="text-right">SLA estourado</TableHead>
                        <TableHead className="text-right">Leads ativos</TableHead>
                        <TableHead className="text-right">Em cotação</TableHead>
                    </TableRow>
                </TableHeader>
                <TableBody>
                    {sorted.map((seller) => (
                        <TableRow key={seller.id} data-vendedor={seller.nome}>
                            <TableCell className="font-medium">{seller.nome}</TableCell>
                            <TableCell className="text-muted-foreground">{seller.filiais.join(", ") || "—"}</TableCell>
                            <TableCell className="text-right tabular-nums">{formatValue(seller.conversas)}</TableCell>
                            <TableCell className="text-right tabular-nums">{formatValue(seller.aguardando)}</TableCell>
                            <TableCell className={seller.slaEstourado > 0 ? "text-right font-semibold tabular-nums text-red-700 dark:text-red-400" : "text-right tabular-nums"}>
                                {formatValue(seller.slaEstourado)}
                            </TableCell>
                            <TableCell className="text-right tabular-nums">{formatValue(seller.leadsAtivos)}</TableCell>
                            <TableCell className="text-right tabular-nums">{formatValue(seller.emCotacao, "brl")}</TableCell>
                        </TableRow>
                    ))}
                </TableBody>
            </Table>
        </div>
    )
}
