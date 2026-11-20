"use client"

import { motion, useReducedMotion } from "framer-motion"
import { Warehouse } from "lucide-react"
import { EmptyState } from "@/components/feedback/EmptyState"
import { ErrorState } from "@/components/feedback/ErrorState"
import { Skeleton } from "@/components/zaturno/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/crm/table"
import { useProductStock } from "../hooks/useStock"
import { useStockRealtime } from "../hooks/useStockRealtime"
import { formatInTransit, formatStockQuantity, formatStockUpdated } from "../utils/stock-status"
import { StockStatusBadge } from "./StockStatusBadge"

const qty = (value: number | null) => (value === null ? <span className="text-muted-foreground">—</span> : formatStockQuantity(value))

/** Aba Estoque da ficha do produto: todas as filiais da empresa (Disponível, Reservado, Em trânsito com a previsão, mínimo, situação e atualização). */
export function ProductStockTab({ productId }: { productId: string }) {
    const { data, isLoading, isError, refetch } = useProductStock(productId)
    const reduceMotion = useReducedMotion()
    useStockRealtime()

    if (isLoading)
        return (
            <div aria-busy="true">
                <Skeleton shape="rect" className="h-[280px]" />
            </div>
        )
    if (isError) return <ErrorState title="Não foi possível carregar o estoque" onRetry={() => void refetch()} />
    const row = data?.items[0]
    if (!data || !row || data.filiais.length === 0) return <EmptyState icon={Warehouse} title="Sem filiais ativas" description="Cadastre as filiais da empresa para acompanhar o estoque por filial." />
    const names = new Map(data.filiais.map((filial) => [filial.id, filial]))

    return (
        <section className="rounded-md border bg-card shadow-sm">
            <Table>
                <TableHeader>
                    <TableRow>
                        <TableHead>Filial</TableHead>
                        <TableHead className="text-right">Disponível</TableHead>
                        <TableHead className="text-right">Reservado</TableHead>
                        <TableHead>Em trânsito</TableHead>
                        <TableHead className="text-right">Estoque mínimo</TableHead>
                        <TableHead>Situação</TableHead>
                        <TableHead>Atualização</TableHead>
                    </TableRow>
                </TableHeader>
                <TableBody>
                    {row.saldos.map((cell, index) => (
                        <motion.tr key={cell.filialId} initial={reduceMotion ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.2, delay: Math.min(index, 10) * 0.02 }} className="border-b">
                            <TableCell className="font-medium">{names.get(cell.filialId)?.nome ?? "Filial"}</TableCell>
                            <TableCell className="text-right font-mono tabular-nums">{qty(cell.disponivel)}</TableCell>
                            <TableCell className="text-right font-mono tabular-nums">{qty(cell.reservado)}</TableCell>
                            <TableCell className="text-xs">{formatInTransit(cell.emTransito, cell.previsaoChegada) ?? <span className="text-muted-foreground">—</span>}</TableCell>
                            <TableCell className="text-right font-mono tabular-nums">{qty(cell.estoqueMinimo)}</TableCell>
                            <TableCell>
                                <StockStatusBadge situacao={cell.situacao} desatualizado={cell.desatualizado} />
                            </TableCell>
                            <TableCell className="text-xs text-muted-foreground">{cell.atualizadoEm ? formatStockUpdated(cell.atualizadoEm) : "—"}</TableCell>
                        </motion.tr>
                    ))}
                </TableBody>
            </Table>
        </section>
    )
}
