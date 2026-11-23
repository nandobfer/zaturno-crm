"use client"

import { AnimatePresence, motion } from "framer-motion"
import { Alert } from "@/components/zaturno/alert"
import { BILLING_MESSAGES } from "../constants"
import type { BillingStateDto } from "../types"
import { formatBillingDate } from "../utils/format"

const item = { initial: { opacity: 0, y: -6 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: -6 }, transition: { duration: 0.2 } }

interface Notice {
    key: string
    appearance: "warning" | "information" | "danger"
    text: string
}

function endedText(causa: string | null): string {
    if (causa === "retentativas_esgotadas") return BILLING_MESSAGES.endedByRetries
    if (causa === "reembolso") return BILLING_MESSAGES.endedByRefund
    if (causa === "contestacao") return BILLING_MESSAGES.endedByDispute
    return BILLING_MESSAGES.endedOther
}

/** Avisos da cobrança no Meu plano (ZC-23): retentativa, cancelamento, troca agendada, sobreposição e encerramento. */
export function billingNotices(billing: BillingStateDto): Notice[] {
    const notices: Notice[] = []
    const sub = billing.assinatura
    if (billing.sobreposto) {
        notices.push({
            key: "sobreposto",
            appearance: "information",
            text: sub ? `Plano definido pela administração; cobrança: ${sub.planoNome}` : "Plano definido pela administração.",
        })
    }
    if (sub?.estado === "em_retentativa") notices.push({ key: "retentativa", appearance: "warning", text: BILLING_MESSAGES.retrying })
    if (sub && (sub.cancelamentoAgendadoPara || sub.estado === "cancelada")) {
        notices.push({ key: "cancelada", appearance: "warning", text: `Assinatura cancelada; vale até ${formatBillingDate(sub.acessoAte ?? sub.cancelamentoAgendadoPara ?? sub.periodoFim)}` })
    }
    if (sub?.trocaPendente) {
        notices.push({ key: "troca", appearance: "information", text: `Troca para ${sub.trocaPendente.planoNome} agendada para ${formatBillingDate(sub.trocaPendente.vigenteEm)}` })
    }
    if (!sub && billing.encerramento) notices.push({ key: "encerrada", appearance: "danger", text: endedText(billing.encerramento.causa) })
    return notices
}

export function BillingNotices({ billing }: { billing: BillingStateDto }) {
    const notices = billingNotices(billing)
    return (
        <div className="flex flex-col gap-150 empty:hidden" data-testid="billing-notices">
            <AnimatePresence initial={false}>
                {notices.map((notice) => (
                    <motion.div key={notice.key} {...item}>
                        <Alert appearance={notice.appearance}>{notice.text}</Alert>
                    </motion.div>
                ))}
            </AnimatePresence>
        </div>
    )
}
