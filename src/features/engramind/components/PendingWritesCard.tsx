"use client"

import { useState } from "react"
import { format } from "date-fns"
import { ptBR } from "date-fns/locale"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { Inbox, Trash2 } from "lucide-react"
import { AnimatedNumber } from "@/components/motion/AnimatedNumber"
import { Button } from "@/components/zaturno/button"
import { Card } from "@/components/zaturno/card"
import { ConfirmDialog } from "@/components/zaturno/confirm-dialog"
import { Lozenge } from "@/components/zaturno/lozenge"
import { cardMotion } from "@/features/integrations/components/detail/draft"
import { IconAction } from "@/components/crm/icon-action"
import { useDiscardPendingWrite, useFlushPendingWrites } from "../hooks/useEngramind"
import type { EngramindConnectionDto, PendingWriteDto } from "../types"

const OP_LABELS: Record<PendingWriteDto["op"], string> = { upsert: "Criar", update: "Editar", archive: "Remover" }

/** Fila das memórias que o Engramind não aceitou (fora do ar): total, falhas, entregar agora e descartar. */
export function PendingWritesCard({ state, readOnly }: { state: EngramindConnectionDto; readOnly: boolean }) {
    const reducedMotion = useReducedMotion()
    const flush = useFlushPendingWrites()
    const discard = useDiscardPendingWrite()
    const [discarding, setDiscarding] = useState<PendingWriteDto | null>(null)
    const pending = state.pending
    return (
        <motion.div {...cardMotion}>
            <Card
                icon={<Inbox />}
                title="Pendências"
                description="Memórias gravadas pelo Agente Atendente enquanto o Engramind estava fora do ar. A rotina entrega a cada minuto."
                actions={
                    !readOnly && pending.total > 0 && (
                        <Button size="sm" isLoading={flush.isPending} loadingLabel="Entregando" onClick={() => flush.mutate()}>
                            Entregar agora
                        </Button>
                    )
                }
            >
                <div className="space-y-3">
                    <p className="text-body text-default">
                        <AnimatedNumber value={pending.total} /> na fila
                        <span className="ml-2 text-body-small text-subtlest">· última entrega {pending.lastRunAt ? format(new Date(pending.lastRunAt), "dd/MM/yyyy 'às' HH:mm", { locale: ptBR }) : "nunca"}</span>
                    </p>
                    <ul className="flex flex-col divide-y rounded-lg border empty:hidden" aria-label="Pendências com falha">
                        <AnimatePresence initial={false}>
                            {pending.failures.map((item) => (
                                <motion.li
                                    key={item.id}
                                    layout={false}
                                    initial={{ opacity: 0, height: 0 }}
                                    animate={{ opacity: 1, height: "auto" }}
                                    exit={{ opacity: 0, height: 0 }}
                                    transition={{ duration: reducedMotion ? 0 : 0.2 }}
                                    className="flex items-start justify-between gap-3 px-3 py-2"
                                    data-pending={item.id}
                                >
                                    <div className="min-w-0">
                                        <p className="flex flex-wrap items-center gap-2 text-body text-default">
                                            {OP_LABELS[item.op]} <span className="break-all text-body-small text-subtle">{item.channel}</span>
                                            {item.failed ? <Lozenge appearance="danger">Recusada</Lozenge> : <Lozenge appearance="warning">{`${item.attempts} tentativa(s)`}</Lozenge>}
                                        </p>
                                        {item.error && <p className="text-body-small break-words text-subtle">{item.error}</p>}
                                    </div>
                                    {!readOnly && <IconAction icon={Trash2} label="Descartar pendência" tone="danger" onClick={() => setDiscarding(item)} />}
                                </motion.li>
                            ))}
                        </AnimatePresence>
                    </ul>
                </div>
            </Card>
            <ConfirmDialog
                open={discarding !== null}
                onOpenChange={(open) => !open && setDiscarding(null)}
                title="Descartar a pendência?"
                description="A gravação não chega ao Engramind e não pode ser recuperada."
                confirmLabel="Descartar pendência"
                appearance="danger"
                onConfirm={async () => {
                    if (discarding) await discard.mutateAsync(discarding.id)
                    setDiscarding(null)
                }}
            />
        </motion.div>
    )
}
