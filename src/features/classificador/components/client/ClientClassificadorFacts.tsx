"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { CalendarClock, History, HelpCircle } from "lucide-react"
import { format } from "date-fns"
import { ptBR } from "date-fns/locale"
import { cn } from "@/lib/utils"
import { NO_CLASS_LABEL } from "../../constants"
import { useClientClassificador } from "../../hooks/useClientClassificador"
import { formatPredicted, ClassificadorClassBadge, RepurchaseBadge } from "../ClassificadorBadges"
import { ClassHistoryDialog } from "./ClassHistoryDialog"
import { WhyClassDialog } from "./WhyClassDialog"

const reveal = { initial: { opacity: 0, height: 0 }, animate: { opacity: 1, height: "auto" }, exit: { opacity: 0, height: 0 }, transition: { duration: 0.2 } }

/**
 * Agente Classificador na ficha do cliente: selo da classe com a nota, situação de recompra, próxima
 * compra prevista, a última mudança de classe ("Era {classe} até {data}.") e os links "Por que" e
 * "Ver histórico". Com o Classificador desligado, não aparece nada.
 */
export function ClientClassificadorFacts({ clientId, clientName, className }: { clientId: string; clientName: string; className?: string }) {
    const query = useClientClassificador(clientId)
    const [why, setWhy] = useState(false)
    const [history, setHistory] = useState(false)
    const data = query.data
    const badge = data?.badge

    return (
        <AnimatePresence initial={false}>
            {data?.ativo && badge && (
                <motion.div key="classificador" {...reveal} className={cn("overflow-hidden", className)} data-testid="client-classificador">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
                        <ClassificadorClassBadge classe={badge.classe} nota={badge.nota} />
                        <RepurchaseBadge status={badge.recompra} />
                        {badge.proximaCompraEm && (
                            <span className="flex items-center gap-1 text-muted-foreground">
                                <CalendarClock className="h-3.5 w-3.5" aria-hidden /> Próxima compra prevista: por volta de {formatPredicted(badge.proximaCompraEm)}
                            </span>
                        )}
                        {data.sinais.length > 0 && (
                            <button type="button" className="inline-flex items-center gap-1 font-medium text-primary hover:underline" onClick={() => setWhy(true)}>
                                <HelpCircle className="h-3.5 w-3.5" aria-hidden /> Por que {badge.classe?.nome ?? NO_CLASS_LABEL}?
                            </button>
                        )}
                    </div>
                    {data.mudanca && (
                        <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                            Era {data.mudanca.de.nome} até {format(new Date(data.mudanca.em), "dd/MM", { locale: ptBR })}.
                            <button type="button" className="inline-flex items-center gap-1 font-medium text-primary hover:underline" onClick={() => setHistory(true)}>
                                <History className="h-3.5 w-3.5" aria-hidden /> Ver histórico
                            </button>
                        </p>
                    )}
                    <WhyClassDialog open={why} onOpenChange={setWhy} clientId={clientId} clientName={clientName} data={data} />
                    <ClassHistoryDialog open={history} onOpenChange={setHistory} clientId={clientId} clientName={clientName} />
                </motion.div>
            )}
        </AnimatePresence>
    )
}
