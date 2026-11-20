"use client"

import { useDeferredValue, useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Warehouse } from "lucide-react"
import { Modal } from "@/components/zaturno/modal"
import { Skeleton } from "@/components/zaturno/skeleton"
import { Search } from "@/components/zaturno/search"
import { EmptyState } from "@/components/feedback/EmptyState"
import { ErrorState } from "@/components/feedback/ErrorState"
import { listItem } from "@/components/motion/presets"
import { cn } from "@/lib/utils"
import { useStockSearch } from "../hooks/useStock"
import { useStockRealtime } from "../hooks/useStockRealtime"
import type { ProductStockRow, StockBranchRef } from "../types"
import { formatStockQuantity } from "../utils/stock-status"
import { StockBalanceLine } from "./StockBalanceLine"
import { StockStatusBadge } from "./StockStatusBadge"

function ProductStock({ row, filiais, clienteFilialId }: { row: ProductStockRow; filiais: StockBranchRef[]; clienteFilialId: string | null }) {
    const names = new Map(filiais.map((filial) => [filial.id, filial.nome]))
    return (
        <motion.li variants={listItem} initial="hidden" animate="visible" exit="exit" className="space-y-2 rounded-md border p-3">
            <p className="text-sm font-medium">
                {row.nome} <span className="font-mono text-[11px] text-muted-foreground">{row.sku}</span>
            </p>
            <ul className="space-y-1.5">
                {row.saldos.map((cell) => {
                    const own = cell.filialId === clienteFilialId
                    return (
                        <li key={cell.filialId} className={cn("flex flex-wrap items-center justify-between gap-2 rounded px-2 py-1 text-xs", own && "bg-primary/5")}>
                            <span className="min-w-0">
                                <span className="font-medium">{names.get(cell.filialId) ?? "Filial"}</span>
                                {own && <span className="ml-1.5 text-[10px] font-semibold uppercase text-primary">Filial do cliente</span>}
                                <StockBalanceLine cell={cell} />
                            </span>
                            <span className="flex items-center gap-2">
                                <span className="font-mono tabular-nums">{cell.disponivel === null ? "—" : formatStockQuantity(cell.disponivel)}</span>
                                <StockStatusBadge situacao={cell.situacao} desatualizado={cell.desatualizado} />
                            </span>
                        </li>
                    )
                })}
            </ul>
        </motion.li>
    )
}

/**
 * "Consultar estoque" do Atendimento (issue #116): busca o produto por nome ou código e mostra o
 * disponível na filial do cliente primeiro, depois nas demais filiais, sem sair da conversa.
 */
export function StockLookupDialog({ open, onOpenChange, clientId }: { open: boolean; onOpenChange: (open: boolean) => void; clientId: string | null }) {
    const [busca, setBusca] = useState("")
    const deferred = useDeferredValue(busca.trim())
    const search = useStockSearch(deferred, { clienteId: clientId, enabled: open && deferred.length >= 2 })
    useStockRealtime()
    const data = search.data

    return (
        <Modal open={open} onOpenChange={onOpenChange} title="Consultar estoque" description="Disponível na filial do cliente primeiro, depois nas demais filiais." className="max-h-[85vh] max-w-xl">
            <div className="flex flex-col gap-4 pt-1 pb-4">
                {/* A busca fica parada no topo enquanto o resultado rola no corpo do Modal. */}
                <div className="sticky top-0 z-10 bg-surface pb-1">
                    <Search label="Buscar produto" value={busca} onValueChange={setBusca} placeholder="Nome ou código do produto..." />
                </div>
                <div className="min-h-[160px]">
                    {deferred.length < 2 ? (
                        <EmptyState icon={Warehouse} className="py-8" title="Busque um produto" description="Digite ao menos 2 letras do nome ou do código." />
                    ) : search.isLoading ? (
                        <div aria-busy="true">
                            <Skeleton shape="rect" className="h-32" />
                        </div>
                    ) : search.isError ? (
                        <ErrorState title="Não foi possível consultar o estoque" onRetry={() => void search.refetch()} />
                    ) : !data || data.items.length === 0 ? (
                        <EmptyState icon={Warehouse} className="py-8" title="Nenhum produto encontrado" description="Confira o nome ou o código do produto." />
                    ) : (
                        <ul className="space-y-2" aria-label="Estoque dos produtos">
                            <AnimatePresence initial={false}>
                                {data.items.map((row) => (
                                    <ProductStock key={row.productId} row={row} filiais={data.filiais} clienteFilialId={data.clienteFilialId} />
                                ))}
                            </AnimatePresence>
                        </ul>
                    )}
                </div>
            </div>
        </Modal>
    )
}
