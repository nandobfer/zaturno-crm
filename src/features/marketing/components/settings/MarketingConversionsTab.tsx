"use client"

import { IndicatorEvents } from "./IndicatorEvents"
import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Target } from "lucide-react"
import { toast } from "sonner"
import { listItem } from "@/components/motion/presets"
import { ErrorState } from "@/components/feedback/ErrorState"
import { Alert } from "@/components/zaturno/alert"
import { Button } from "@/components/zaturno/button"
import { Card } from "@/components/zaturno/card"
import { ConfirmDialog } from "@/components/zaturno/confirm-dialog"
import { EmptyState } from "@/components/zaturno/empty-state"
import { Skeleton } from "@/components/zaturno/skeleton"
import { apiErrorMessage } from "@/lib/api"
import { guideTarget } from "@/features/guides/catalog/targets"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { LOCAL_EVALUATION_NOTICE } from "../../conversions/constants"
import type { ConversionEventDto } from "../../conversions/types"
import { useConversionEvents, useEventMappingRealtime, useUpdateEvent } from "../../hooks/useMarketingEvents"
import { ConversionSimulationDialog } from "../conversions/ConversionSimulationDialog"
import { ConversionEventCard } from "./ConversionEventCard"
import { ConversionEventDialog, type EventDialogState } from "./ConversionEventDialog"
import { ConversionEventVersions } from "./ConversionEventVersions"
import { ConversionSuggestions } from "./ConversionSuggestions"

type Opened = { kind: "versions" | "toggle" | "simulate"; event: ConversionEventDto }

/** Configurações › Marketing › Conversões (ZC-95): os marcos comerciais da empresa e os fatos do CRM que os representam. */
export function MarketingConversionsTab() {
    useEventMappingRealtime()
    const events = useConversionEvents()
    const update = useUpdateEvent()
    const { can } = usePermissions()
    const [form, setForm] = useState<EventDialogState | null>(null)
    const [opened, setOpened] = useState<Opened | null>(null)
    const canConfigure = can("marketing.configure")
    const canSimulate = can("marketing.view") && can("funnel.view")
    const close = () => setOpened(null)

    if (events.isLoading) {
        return (
            <div className="space-y-3" aria-busy="true">
                <Skeleton shape="rect" height="3rem" />
                <Skeleton shape="rect" height="8rem" />
                <Skeleton shape="rect" height="8rem" />
            </div>
        )
    }
    if (events.isError || !events.data) return <ErrorState title="Não foi possível carregar os eventos" description={apiErrorMessage(events.error, "Tente novamente.")} onRetry={() => void events.refetch()} />
    const { eventos, sugestoes, indisponivel } = events.data
    const used = new Set(eventos.map((event) => event.acontecimento))
    const create = (
        <Button type="button" appearance="primary" iconBefore="plus" onClick={() => setForm({ event: null })} {...guideTarget("marketing.evento-novo")}>
            Novo evento
        </Button>
    )
    const toggled = opened?.kind === "toggle" ? opened.event : null

    return (
        <div className="space-y-4">
            <Alert appearance="information">{LOCAL_EVALUATION_NOTICE}</Alert>
            {indisponivel && <Alert appearance="warning">{indisponivel}</Alert>}
            {canConfigure && <ConversionSuggestions suggestions={sugestoes.filter((item) => !used.has(item.acontecimento))} onPick={(preset) => setForm({ event: null, preset })} />}
            {canConfigure && <IndicatorEvents events={eventos}/>}
            <Card
                icon={<Target />}
                title="Eventos comerciais"
                description="Cada evento representa um fato real do CRM. As mudanças valem dali em diante e o histórico fica como estava."
                actions={canConfigure && eventos.length > 0 ? create : undefined}
                {...guideTarget("marketing.eventos")}
            >
                {eventos.length === 0 ? (
                    <EmptyState icon="activity" title="Nenhum evento configurado" description={canConfigure ? "Comece por uma sugestão ou crie o seu." : "Quem configura o Marketing da empresa pode criar os eventos."} action={canConfigure ? create : undefined} />
                ) : (
                    <ul className="space-y-3" aria-label="Eventos comerciais">
                        <AnimatePresence mode="popLayout" initial={false}>
                            {eventos.map((event) => (
                                <motion.li key={event.id} variants={listItem} initial="hidden" animate="visible" exit="exit">
                                    <ConversionEventCard
                                        event={event}
                                        canConfigure={canConfigure}
                                        canSimulate={canSimulate}
                                        onEdit={() => setForm({ event })}
                                        onVersions={() => setOpened({ kind: "versions", event })}
                                        onToggle={() => setOpened({ kind: "toggle", event })}
                                        onSimulate={() => setOpened({ kind: "simulate", event })}
                                    />
                                </motion.li>
                            ))}
                        </AnimatePresence>
                    </ul>
                )}
            </Card>
            {form && <ConversionEventDialog key={form.event?.id ?? form.preset?.id ?? "novo"} state={form} onClose={() => setForm(null)} />}
            {opened?.kind === "versions" && <ConversionEventVersions event={opened.event} onClose={close} />}
            {opened?.kind === "simulate" && <ConversionSimulationDialog event={opened.event} onClose={close} />}
            <ConfirmDialog
                open={Boolean(toggled)}
                onOpenChange={(open) => !open && close()}
                title={toggled ? `${toggled.ativo ? "Desativar" : "Ativar"} “${toggled.nome}”?` : ""}
                description={toggled?.ativo ? "Novos fatos deixam de ser registrados e o que ainda não foi avaliado fica bloqueado. O histórico não muda." : "Vale para os fatos a partir de agora. O que aconteceu enquanto o evento estava desativado não é recuperado."}
                confirmLabel={toggled?.ativo ? "Desativar evento" : "Ativar evento"}
                appearance={toggled?.ativo ? "danger" : "primary"}
                errorMessage="Não foi possível salvar. Confira o mapeamento do evento e tente de novo."
                onConfirm={async () => {
                    if (!toggled) return
                    await update.mutateAsync({ id: toggled.id, versao: toggled.versao, ativo: !toggled.ativo })
                    toast.success(toggled.ativo ? "Evento desativado" : "Evento ativado")
                    close()
                }}
            />
        </div>
    )
}
