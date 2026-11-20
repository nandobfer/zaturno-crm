"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { CalendarClock, Lock, Pencil, Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { ErrorState } from "@/components/feedback/ErrorState"
import { listItem } from "@/components/motion/presets"
import { apiErrorMessage } from "@/lib/api"
import { getColor } from "@/lib/constants/color-palette"
import { cn } from "@/lib/utils"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { useAppointmentTypes, useAppointmentTypesRealtime, useSaveAppointmentType } from "../../hooks/useAppointmentTypes"
import type { AppointmentTypeDto } from "../../types"
import { AppointmentTypeDialog } from "./AppointmentTypeDialog"
import { InDevelopmentBadge } from "@/features/layout/components/ModulePlaceholder"
import { ReturnSettingsCard } from "@/features/portfolios/components/settings/ReturnSettingsCard"
import { SaleTrialSettingsCard } from "@/features/portfolios/components/settings/SaleTrialSettingsCard"
import { ImportanceSettingsCard } from "@/features/client-importance/components/settings/ImportanceSettingsCard"
import { MorningSummarySettingsCard } from "@/features/my-day/components/settings/MorningSummarySettingsCard"
import { VisitSettingsCard } from "@/features/visits/components/settings/VisitSettingsCard"

const fade = { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0.18 } }

/**
 * Aba "Carteira" das configurações: a Devolução ao Bolsão (issue #88), a Importância do cliente (issue #87), o Resumo matinal (issue #90), Visitas (issue #51) e os tipos de compromisso da Agenda (issue #89). Visita, Reunião e
 * Ligação são fixos (com cadeado; Visita só com Visitas ligado); a empresa inclui os outros com nome,
 * cor e ativo. Desativado não aparece em compromissos novos.
 */
export function PortfolioSettingsTab() {
    return (
        <div className="flex flex-col gap-4">
            <ReturnSettingsCard />
            <SaleTrialSettingsCard />
            <ImportanceSettingsCard />
            <MorningSummarySettingsCard />
            <VisitSettingsCard />
            <AppointmentTypesSection />
        </div>
    )
}

function AppointmentTypesSection() {
    const { can } = usePermissions()
    const canEdit = can("settings.portfolio.edit")
    const types = useAppointmentTypes()
    const save = useSaveAppointmentType()
    useAppointmentTypesRealtime()
    const [editing, setEditing] = useState<AppointmentTypeDto | "novo" | null>(null)

    return (
        <AnimatePresence mode="wait" initial={false}>
            {types.isLoading ? (
                <motion.div key="loading" {...fade} className="space-y-3" aria-busy="true" aria-label="Carregando os tipos de compromisso">
                    <Skeleton className="h-48 w-full" />
                </motion.div>
            ) : types.isError || !types.data ? (
                <motion.div key="error" {...fade}>
                    <ErrorState title="Não foi possível carregar os tipos de compromisso" description={apiErrorMessage(types.error, "Tente novamente.")} onRetry={() => void types.refetch()} />
                </motion.div>
            ) : (
                <motion.section key="content" {...fade} className="rounded-md border bg-card p-4" aria-labelledby="tipos-compromisso-title">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                            <h2 id="tipos-compromisso-title" className="text-sm font-semibold">
                                Tipos de compromisso
                            </h2>
                            <p className="mt-0.5 text-xs text-muted-foreground">Tipos que podem ser escolhidos ao agendar um compromisso na Agenda. Visita, Reunião e Ligação são fixos.</p>
                        </div>
                        {canEdit && (
                            <Button type="button" size="sm" onClick={() => setEditing("novo")}>
                                <Plus className="mr-1.5 h-3.5 w-3.5" aria-hidden /> Novo tipo
                            </Button>
                        )}
                    </div>
                    <motion.ul className="mt-3 divide-y">
                        <AnimatePresence initial={false}>
                            {types.data.map((item) => (
                                <motion.li key={item.id} layout="position" variants={listItem} initial="hidden" animate="visible" exit="exit" className="flex flex-wrap items-center gap-3 py-2.5" data-testid={`appointment-type-${item.id}`}>
                                    <CalendarClock className={cn("h-4 w-4 shrink-0", !item.ativo && "opacity-40")} style={{ color: getColor(item.cor).hex }} aria-hidden />
                                    <div className="min-w-0 flex-1">
                                        <p className="flex flex-wrap items-center gap-1.5 text-sm font-medium">
                                            {item.nome}
                                            {item.fixo && (
                                                <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">
                                                    <Lock className="h-3 w-3" aria-hidden /> Fixo
                                                </span>
                                            )}
                                            {item.emDesenvolvimento && <InDevelopmentBadge />}
                                            {!item.ativo && <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">Inativo</span>}
                                        </p>
                                        <p className="truncate text-xs text-muted-foreground">{item.dependencia ? `Exige ${item.dependencia}.` : item.fixo ? "Não pode ser editado." : `Cor: ${getColor(item.cor).label}`}</p>
                                    </div>
                                    {canEdit && !item.fixo && (
                                        <div className="flex items-center gap-2">
                                            <Switch
                                                checked={item.ativo}
                                                aria-label={item.ativo ? `Desativar ${item.nome}` : `Ativar ${item.nome}`}
                                                disabled={item.id.startsWith("novo-")}
                                                onCheckedChange={(ativo) => save.mutate({ id: item.id, data: { ativo }, successMessage: ativo ? "Tipo ativado." : "Tipo desativado." })}
                                            />
                                            <Button type="button" size="icon" variant="ghost" className="h-8 w-8" aria-label={`Editar ${item.nome}`} disabled={item.id.startsWith("novo-")} onClick={() => setEditing(item)}>
                                                <Pencil className="h-4 w-4" aria-hidden />
                                            </Button>
                                        </div>
                                    )}
                                </motion.li>
                            ))}
                        </AnimatePresence>
                    </motion.ul>
                    <AppointmentTypeDialog
                        open={editing !== null}
                        onOpenChange={(open) => !open && setEditing(null)}
                        appointmentType={editing === "novo" ? null : editing}
                        saving={save.isPending}
                        onSubmit={async (data) => {
                            const target = editing === "novo" ? null : editing
                            const result = await save.mutateAsync({ id: target?.id ?? null, data, successMessage: target ? "Tipo de compromisso atualizado." : "Tipo de compromisso incluído." }).catch(() => null)
                            return Boolean(result)
                        }}
                    />
                </motion.section>
            )}
        </AnimatePresence>
    )
}
