"use client"

import { AnimatePresence, motion } from "framer-motion"
import { Button } from "@/components/zaturno/button"
import { Lozenge } from "@/components/zaturno/lozenge"
import { useSeatsCancel, usePaymentPortal } from "../hooks/useBilling"
import type { BillingSubscriptionDto } from "../types"
import { formatBillingDate, formatCents } from "../utils/format"

const item = { initial: { opacity: 0, y: 6 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, height: 0 }, transition: { duration: 0.2 } }

/** Situação do bloco: ativo, em retentativa ou "X vagas saem em dd/mm/aaaa". */
export function seatBlockStatus(block: BillingSubscriptionDto): { text: string; appearance: "success" | "warning" | "neutral" } {
    const leaving = block.cancelamentoAgendadoPara ?? (block.estado === "cancelada" ? block.acessoAte : null)
    if (leaving) return { text: `${block.quantidade} ${block.quantidade === 1 ? "vaga sai" : "vagas saem"} em ${formatBillingDate(leaving)}`, appearance: "neutral" }
    if (block.estado === "em_retentativa") return { text: "Em retentativa", appearance: "warning" }
    return { text: "Ativo", appearance: "success" }
}

interface SeatBlocksListProps {
    blocks: BillingSubscriptionDto[]
    canManage: boolean
    /** Pagamento disponível (sem ele, as ações somem). */
    available: boolean
}

/** Blocos de vagas (ZC-23, §7.5): quantidade, preço contratado, renovação e situação, com as ações de cada um. */
export function SeatBlocksList({ blocks, canManage, available }: SeatBlocksListProps) {
    const cancel = useSeatsCancel()
    const portal = usePaymentPortal()
    if (blocks.length === 0) return null
    const prices = new Set(blocks.map((block) => block.precoUnitarioCentavos))
    return (
        <div className="flex flex-col gap-100">
            {prices.size > 1 && <p className="text-body-small text-subtle">Os blocos mantêm o preço da contratação: {[...prices].map(formatCents).join(" e ")} por vaga.</p>}
            <ul className="flex flex-col gap-100" aria-label="Vagas adicionais contratadas">
                <AnimatePresence initial={false}>
                    {blocks.map((block) => {
                        const status = seatBlockStatus(block)
                        const renewing = block.estado === "ativa" || block.estado === "em_retentativa"
                        return (
                            <motion.li key={block.id} {...item} className="flex flex-wrap items-center gap-150 rounded-md border border-default p-150" data-testid="seat-block">
                                <div className="flex min-w-0 flex-1 flex-col gap-025">
                                    <span className="text-body text-default">
                                        {block.quantidade} {block.quantidade === 1 ? "vaga" : "vagas"} · {formatCents(block.precoUnitarioCentavos)} por vaga/mês
                                    </span>
                                    <span className="text-body-small text-subtle">
                                        {renewing && !block.cancelamentoAgendadoPara ? `Renova em ${formatBillingDate(block.proximaCobranca ?? block.periodoFim)}` : `Pago até ${formatBillingDate(block.periodoFim)}`}
                                    </span>
                                </div>
                                <Lozenge appearance={status.appearance}>{status.text}</Lozenge>
                                {canManage && available && (
                                    <div className="flex flex-wrap gap-100">
                                        {renewing && !block.cancelamentoAgendadoPara && (
                                            <Button appearance="subtle" onClick={() => cancel.mutate({ id: block.id, agendar: true })}>
                                                Cancelar no fim do período
                                            </Button>
                                        )}
                                        {block.podeDesfazer && <Button onClick={() => cancel.mutate({ id: block.id, agendar: false })}>Manter vagas</Button>}
                                        <Button appearance="subtle" isLoading={portal.isPending && portal.variables === block.id} onClick={() => portal.mutate(block.id)}>
                                            Gerenciar pagamento
                                        </Button>
                                    </div>
                                )}
                            </motion.li>
                        )
                    })}
                </AnimatePresence>
            </ul>
        </div>
    )
}
