"use client"

import { AnimatePresence, motion } from "framer-motion"
import { Alert } from "@/components/zaturno/alert"
import { Card } from "@/components/zaturno/card"
import { SeatBlocksList } from "@/features/billing/components/SeatBlocksList"
import { SeatsPurchaseForm } from "@/features/billing/components/SeatsPurchaseForm"
import { BILLING_MESSAGES } from "@/features/billing/constants"
import type { BillingStateDto } from "@/features/billing/types"
import type { CompanyPlanOverviewDto } from "../types"
import { formatCount } from "../utils/format"

interface PlanSeatsBlockProps {
    overview: CompanyPlanOverviewDto
    billing: BillingStateDto | undefined
    canManage: boolean
}

/** "N usuários de M incluídos + K vagas adicionais". */
export function seatsSummaryText(usado: number, incluidos: number | null, vagas: number): string {
    const users = `${formatCount(usado)} ${usado === 1 ? "usuário" : "usuários"}`
    if (incluidos === null) return users
    const extra = vagas > 0 ? ` + ${formatCount(vagas)} ${vagas === 1 ? "vaga adicional" : "vagas adicionais"}` : ""
    return `${users} de ${formatCount(incluidos)} incluídos${extra}`
}

const fade = { initial: { opacity: 0, y: 6 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0 }, transition: { duration: 0.2 } }

/**
 * Bloco Usuários do Meu plano (ZC-23, §7.5): contagem, compra de vagas (preço por vaga, quantidade e total animado) e
 * os blocos contratados. Sem permissão, tudo só leitura; plano sem preço de vaga (ou descontinuado) mostra só a contagem
 * e os blocos que ainda existem.
 */
export function PlanSeatsBlock({ overview, billing, canManage }: PlanSeatsBlockProps) {
    const usuarios = overview.uso.find((item) => item.feature === "usuarios")
    const blocks = billing?.vagas ?? []
    const leaving = blocks.filter((block) => block.cancelamentoAgendadoPara).reduce((sum, block) => sum + block.quantidade, 0)
    const canBuy = Boolean(canManage && billing?.disponivel && overview.vagaAdicional && overview.vagaAdicional > 0 && !overview.descontinuadoAte)
    const belowUsers = usuarios?.limite != null && leaving > 0 && usuarios.usado > usuarios.limite - leaving
    return (
        <Card title="Usuários" headingLevel={2} id="usuarios" data-testid="plan-seats">
            <p className="text-body text-default" data-testid="plan-seats-summary">
                {usuarios ? seatsSummaryText(usuarios.usado, overview.usuariosIncluidos, overview.vagasAtivas) : "—"}
            </p>
            <AnimatePresence initial={false}>
                {belowUsers && (
                    <motion.div key="below" {...fade}>
                        <Alert appearance="warning">{BILLING_MESSAGES.seatsBelowUsers}</Alert>
                    </motion.div>
                )}
            </AnimatePresence>
            {canBuy && <SeatsPurchaseForm precoVaga={overview.vagaAdicional!} billingData={billing?.dadosCobranca ?? null} />}
            <SeatBlocksList blocks={blocks} canManage={canManage} available={billing?.disponivel ?? false} />
        </Card>
    )
}
