"use client"

import { AnimatePresence, motion } from "framer-motion"
import { format } from "date-fns"
import { ptBR } from "date-fns/locale"
import { Check, Inbox, Loader2, UserPlus, X } from "lucide-react"
import { listItem } from "@/components/motion/presets"
import { Button } from "@/components/ui/button"
import type { PortfolioRequestDto } from "../../types"

interface RequestListProps {
    pedidos: PortfolioRequestDto[]
    pendingId: string | null
    onApprove: (request: PortfolioRequestDto) => void
    onReject: (request: PortfolioRequestDto) => void
    onFulfill: (request: PortfolioRequestDto) => void
}

function title(pedido: PortfolioRequestDto): string {
    if (pedido.tipo === "cliente") return `${pedido.solicitanteNome} pede ${pedido.clienteNome ?? "um cliente"}`
    return `${pedido.solicitanteNome} pede ${pedido.quantidade ? `${pedido.quantidade} ${pedido.quantidade === 1 ? "cliente" : "clientes"}` : "mais clientes"}`
}

function detail(pedido: PortfolioRequestDto): string {
    const parts = [format(new Date(pedido.criadoEm), "dd/MM/yyyy", { locale: ptBR })]
    if (pedido.tipo === "cliente") parts.push(pedido.donoAtualNome ? `hoje com ${pedido.donoAtualNome}` : "no Bolsão")
    if (pedido.clienteCidade) parts.push(pedido.clienteCidade)
    if (pedido.cidades.length) parts.push(pedido.cidades.join(", "))
    return parts.join(" · ")
}

/** Pedidos aguardando (issue #88): Aprovar / Recusar o pedido de um cliente; Atender / Recusar o de mais clientes. */
export function RequestList({ pedidos, pendingId, onApprove, onReject, onFulfill }: RequestListProps) {
    return (
        <section className="rounded-md border bg-card p-4" aria-labelledby="requests-title">
            <h2 id="requests-title" className="text-sm font-semibold">
                Pedidos aguardando aprovação
            </h2>
            {pedidos.length === 0 ? (
                <p className="mt-3 flex items-center gap-2 text-sm text-muted-foreground">
                    <Inbox className="h-4 w-4" aria-hidden /> Nenhum pedido aguardando.
                </p>
            ) : (
                <motion.ul className="mt-2 divide-y">
                    <AnimatePresence initial={false}>
                        {pedidos.map((pedido) => {
                            const busy = pendingId === pedido.id
                            return (
                                <motion.li key={pedido.id} layout="position" variants={listItem} initial="hidden" animate="visible" exit="exit" className="flex flex-wrap items-center gap-3 py-3" data-testid={`request-${pedido.id}`}>
                                    <div className="min-w-0 flex-1">
                                        <p className="truncate text-sm font-medium">{title(pedido)}</p>
                                        <p className="truncate text-xs text-muted-foreground">{detail(pedido)}</p>
                                        <p className="mt-0.5 text-xs">{pedido.motivo}</p>
                                    </div>
                                    <div className="flex shrink-0 items-center gap-2">
                                        <Button size="sm" variant="outline" disabled={busy} onClick={() => onReject(pedido)}>
                                            <X className="mr-1.5 h-3.5 w-3.5" aria-hidden /> Recusar
                                        </Button>
                                        {pedido.tipo === "cliente" ? (
                                            <Button size="sm" disabled={busy} onClick={() => onApprove(pedido)}>
                                                {busy ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" aria-hidden /> : <Check className="mr-1.5 h-3.5 w-3.5" aria-hidden />} Aprovar
                                            </Button>
                                        ) : (
                                            <Button size="sm" disabled={busy} onClick={() => onFulfill(pedido)}>
                                                <UserPlus className="mr-1.5 h-3.5 w-3.5" aria-hidden /> Atender
                                            </Button>
                                        )}
                                    </div>
                                </motion.li>
                            )
                        })}
                    </AnimatePresence>
                </motion.ul>
            )}
        </section>
    )
}
