"use client"

import { AnimatePresence, motion } from "framer-motion"
import { Sparkles } from "lucide-react"
import { Modal } from "@/components/zaturno/modal"
import { Skeleton } from "@/components/zaturno/skeleton"
import { NO_CLASS_LABEL, SIGNAL_LABELS } from "../../constants"
import { useClassExplanation } from "../../hooks/useClientClassificador"
import type { ClientClassificadorDto } from "../../types"
import { ClassificadorClassBadge } from "../ClassificadorBadges"

interface WhyClassDialogProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    clientId: string
    clientName: string
    data: ClientClassificadorDto
}

/** "Recência 90 · Frequência 60 · Valor 75 · …" (sinais com peso). */
export const signalsLine = (sinais: ClientClassificadorDto["sinais"]) => sinais.map((item) => `${SIGNAL_LABELS[item.sinal]} ${item.nota}`).join(" · ")

/**
 * "Por que {classe}?": a nota e o peso de cada sinal (Valor só como nota, nunca em dinheiro) e a
 * explicação da IA. Sem IA, mostra só as notas, sem mensagem de erro.
 */
export function WhyClassDialog({ open, onOpenChange, clientId, clientName, data }: WhyClassDialogProps) {
    const explanation = useClassExplanation(clientId, open)
    const badge = data.badge
    const classe = badge?.classe?.nome ?? NO_CLASS_LABEL

    return (
        <Modal open={open} onOpenChange={onOpenChange} icon={Sparkles} title={`Por que ${classe}?`} description={clientName}>
            <div className="space-y-4">
                {badge && <ClassificadorClassBadge classe={badge.classe} nota={badge.nota} />}
                <p className="text-sm text-muted-foreground" data-testid="why-signals">
                    {signalsLine(data.sinais)}
                </p>
                <ul className="space-y-2.5" aria-label="Notas dos sinais">
                    {data.sinais.map((item) => (
                        <li key={item.sinal} className="space-y-1 text-sm">
                            <div className="flex items-center justify-between gap-2">
                                <span>{SIGNAL_LABELS[item.sinal]}</span>
                                <span className="tabular-nums text-muted-foreground">
                                    {item.nota} <span className="text-xs">· peso {item.peso}%</span>
                                </span>
                            </div>
                            <div className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
                                <motion.div className="h-full rounded-full bg-brand-bold" initial={{ scaleX: 0 }} animate={{ scaleX: item.nota / 100 }} style={{ originX: 0 }} transition={{ duration: 0.3, ease: "easeOut" }} />
                            </div>
                        </li>
                    ))}
                </ul>
                <AnimatePresence mode="wait" initial={false}>
                    {explanation.isLoading ? (
                        <motion.div key="loading" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="space-y-2" aria-busy="true">
                            <Skeleton shape="rect" className="h-4" />
                            <Skeleton shape="rect" className="h-4 w-2/3" />
                        </motion.div>
                    ) : explanation.data ? (
                        <motion.p key="text" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="flex items-start gap-2 rounded-md bg-discovery p-3 text-sm">
                            <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-discovery" aria-hidden />
                            <span>{explanation.data}</span>
                        </motion.p>
                    ) : null}
                </AnimatePresence>
            </div>
        </Modal>
    )
}
