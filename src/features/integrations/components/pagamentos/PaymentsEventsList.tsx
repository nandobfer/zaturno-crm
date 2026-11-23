"use client"

import { AnimatePresence, motion } from "framer-motion"
import { Button } from "@/components/zaturno/button"
import { EmptyState } from "@/components/zaturno/empty-state"
import { Lozenge } from "@/components/zaturno/lozenge"
import { Skeleton } from "@/components/zaturno/skeleton"
import { ErrorState } from "@/components/feedback/ErrorState"
import { apiErrorMessage } from "@/lib/api"
import { useBillingEvents, useReprocessEvent } from "@/features/billing/hooks/usePaymentsAdmin"
import type { BillingEventDto } from "@/features/billing/types"
import { formatDayTime } from "@/features/company-plan/utils/format"

const RESULT: Record<BillingEventDto["resultado"], { label: string; appearance: "success" | "neutral" | "danger" | "information" }> = {
    processando: { label: "Processando", appearance: "information" },
    processado: { label: "Processado", appearance: "success" },
    ignorado: { label: "Ignorado", appearance: "neutral" },
    falha: { label: "Falha", appearance: "danger" },
}

const item = { initial: { opacity: 0, y: -6 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0 }, transition: { duration: 0.2 } }

/** Últimos 50 eventos do gateway (ZC-23): tipo, data, empresa, resultado e motivo, com "Reprocessar" nos que falharam. */
export function PaymentsEventsList({ canEdit }: { canEdit: boolean }) {
    const query = useBillingEvents()
    const reprocess = useReprocessEvent()
    if (query.isLoading) return <Skeleton shape="rect" height="8rem" />
    if (query.isError || !query.data) return <ErrorState title="Não foi possível carregar os eventos" description={apiErrorMessage(query.error, "Tente novamente.")} onRetry={() => void query.refetch()} />
    if (query.data.length === 0) return <EmptyState icon="file-text" title="Nenhum evento recebido" description="Os eventos do gateway aparecem aqui assim que o webhook for chamado." />
    return (
        <ul className="flex flex-col gap-100" aria-label="Eventos do gateway" data-testid="payments-events">
            <AnimatePresence initial={false}>
                {query.data.map((event) => {
                    const result = RESULT[event.resultado]
                    return (
                        <motion.li key={event.id} {...item} className="flex flex-wrap items-center gap-150 rounded-md border border-default p-150">
                            <div className="flex min-w-0 flex-1 flex-col gap-025">
                                <span className="font-mono text-body-small text-default">{event.evento}</span>
                                <span className="text-body-small text-subtle">
                                    {formatDayTime(event.recebidoEm)} · {event.empresa?.nome ?? "Sem empresa"} · {event.modo === "producao" ? "Produção" : "Modo Teste"}
                                    {event.tentativas > 1 ? ` · ${event.tentativas} tentativas` : ""}
                                </span>
                                {event.motivo && <span className="text-body-small text-subtle">{event.motivo}</span>}
                            </div>
                            <Lozenge appearance={result.appearance}>{result.label}</Lozenge>
                            {canEdit && event.resultado === "falha" && (
                                <Button isLoading={reprocess.isPending && reprocess.variables === event.id} onClick={() => reprocess.mutate(event.id)}>
                                    Reprocessar
                                </Button>
                            )}
                        </motion.li>
                    )
                })}
            </AnimatePresence>
        </ul>
    )
}
