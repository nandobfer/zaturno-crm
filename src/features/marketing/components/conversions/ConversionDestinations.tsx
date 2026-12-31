"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { RotateCcw } from "lucide-react"
import { toast } from "sonner"
import { listItem } from "@/components/motion/presets"
import { Button } from "@/components/zaturno/button"
import { ConfirmDialog } from "@/components/zaturno/confirm-dialog"
import { apiErrorMessage } from "@/lib/api"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { META_EVENT_FACT, META_EVENT_LABELS } from "../../conversions/destinations/meta-whatsapp/constants"
import type { ConversionDestinationDto } from "../../conversions/destinations/meta-whatsapp/types"
import type { ConversionDetailDto } from "../../conversions/types"
import { useStageSimulation } from "../../hooks/useMetaConversionLeads"
import { useReprocessMeta, useResolveMeta } from "../../hooks/useMetaDeliveries"
import { ConversionEvidenceDialog } from "./ConversionEvidenceDialog"
import { ConversionStatus, formatWhen, Impediments } from "./ConversionStatus"

const FACTS: readonly string[] = Object.values(META_EVENT_FACT)

/** Situação da conversão em cada vínculo da Meta (ZC-100) e o que a pessoa pode fazer a respeito. */
export function ConversionDestinations({ leadId, conversion }: { leadId: string; conversion: ConversionDetailDto }) {
    const { can } = usePermissions()
    const reprocess = useReprocessMeta(leadId, conversion.id)
    const resolve = useResolveMeta(leadId, conversion.id)
    const [proving, setProving] = useState(false)
    const [answer, setAnswer] = useState<{ deliveryId: string; tentativa: string; recebido: boolean } | null>(null)
    const canManage = can("marketing.manage_sends")
    const { destinos } = conversion
    const canProve = canManage && destinos.some((item) => !item.formularioMeta) && FACTS.includes(conversion.acontecimento)
    if (destinos.length === 0) return null

    const retry = (id: string) =>
        reprocess.mutate(id, { onSuccess: () => toast.success("Envio colocado na fila"), onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível reprocessar.")) })
    return (
        <section className="space-y-2" aria-labelledby="conversao-destinos">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 id="conversao-destinos" className="text-xs font-semibold text-muted-foreground">
                    {destinos.some((item) => item.formularioMeta) ? "Meta Ads — Resultados" : "Meta Ads — WhatsApp"}
                </h3>
                {canProve && (
                    <Button type="button" size="sm" onClick={() => setProving(true)}>
                        Comprovar canal
                    </Button>
                )}
            </div>
            <ul className="space-y-2">
                <AnimatePresence initial={false}>
                    {destinos.map((item) => (
                        <motion.li key={item.id} variants={listItem} initial="hidden" animate="visible" exit="exit" className="space-y-2 rounded-lg border p-3">
                            <Destination item={item} />
                            {item.formularioMeta && !item.versaoAnterior && <Simulation leadId={leadId} conversionId={conversion.id} connection={item.conexaoId} />}
                            {canManage && item.podeReprocessar && (
                                <Button
                                    type="button"
                                    size="sm"
                                    appearance="subtle"
                                    iconBefore={RotateCcw}
                                    isLoading={reprocess.isPending && reprocess.variables === item.id}
                                    onClick={() => retry(item.id)}
                                >
                                    Reprocessar
                                </Button>
                            )}
                            {canManage && item.conferencia && (
                                <div className="flex flex-wrap gap-2">
                                    <Button type="button" size="sm" onClick={() => setAnswer({ deliveryId: item.id, tentativa: item.conferencia!, recebido: true })}>
                                        A Meta recebeu
                                    </Button>
                                    <Button type="button" size="sm" onClick={() => setAnswer({ deliveryId: item.id, tentativa: item.conferencia!, recebido: false })}>
                                        Não recebeu
                                    </Button>
                                </div>
                            )}
                        </motion.li>
                    ))}
                </AnimatePresence>
            </ul>
            {proving && <ConversionEvidenceDialog leadId={leadId} conversionId={conversion.id} onClose={() => setProving(false)} />}
            <ConfirmDialog
                open={Boolean(answer)}
                onOpenChange={(open) => !open && setAnswer(null)}
                title={answer?.recebido ? "Confirmar que a Meta recebeu?" : "Confirmar que a Meta não recebeu?"}
                description={
                    answer?.recebido
                        ? "O envio é encerrado e não será repetido."
                        : "O resultado volta para a fila e pode ser enviado de novo. A Meta não descarta repetidos: confirme só depois de conferir no Gerenciador de Eventos."
                }
                confirmLabel={answer?.recebido ? "Confirmar recebimento" : "Liberar novo envio"}
                appearance={answer?.recebido ? "primary" : "danger"}
                errorMessage="Não foi possível registrar. Feche e confira a situação atual do envio."
                onConfirm={async () => {
                    if (!answer) return
                    await resolve.mutateAsync(answer)
                    toast.success("Conferência registrada")
                    setAnswer(null)
                }}
            />
        </section>
    )
}

function Destination({ item }: { item: ConversionDestinationDto }) {
    const guidance = item.impedimentos.flatMap((impediment) => impediment.orientacao ?? [])
    return (
        <>
            <div className="flex flex-wrap items-start justify-between gap-2">
                <p className="min-w-0 text-sm font-medium wrap-anywhere">
                    {item.conexaoNome}{" "}
                    <span className="text-xs font-normal text-muted-foreground">
                        · {item.formularioMeta ? `Meta — Formulários · ${item.formularioMeta.etapa}` : item.eventoMeta ? META_EVENT_LABELS[item.eventoMeta] : "WhatsApp"}
                    </span>
                </p>
                <ConversionStatus status={item.situacao} />
            </div>
            {item.formularioMeta && (
                <p className="text-xs">
                    Conjunto {item.formularioMeta.datasetId} · {item.modo === "simulacao" ? "Simulação" : "Transmissão"} · Tentativas: {item.tentativas}
                    {item.formularioMeta.proximaEm && ` · Próxima avaliação: ${formatWhen(item.formularioMeta.proximaEm)}`}
                </p>
            )}
            {item.versaoAnterior && <p className="text-xs text-muted-foreground">Envio de uma versão anterior deste resultado. Confira na Meta para liberar o atual.</p>}
            <Impediments items={item.impedimentos} />
            {guidance.map((text) => (
                <p key={text} className="text-xs">
                    {text}
                </p>
            ))}
            {item.motivo && <p className="text-xs text-muted-foreground">{item.motivo}</p>}
            {item.transmitidaEm && <p className="text-xs text-muted-foreground">Enviado em {formatWhen(item.transmitidaEm)}</p>}
        </>
    )
}

function Simulation({ leadId, conversionId, connection }: { leadId: string; conversionId: string; connection: string }) {
    const action = useStageSimulation(leadId, conversionId)
    return (
        <Button type="button" size="sm" isLoading={action.isPending} onClick={() => action.mutate(connection)}>
            Simular estágio
        </Button>
    )
}
