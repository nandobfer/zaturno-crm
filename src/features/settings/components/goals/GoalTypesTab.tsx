"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Pencil, Plus, Target } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { ErrorState } from "@/components/feedback/ErrorState"
import { listItem } from "@/components/motion/presets"
import { apiErrorMessage } from "@/lib/api"
import { cn } from "@/lib/utils"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { GOAL_METRIC_DESCRIPTION, GOAL_VALUE_TYPE_LABEL } from "@/features/goal-types/constants"
import { useGoalTypes, useGoalTypesRealtime, useSaveGoalType } from "@/features/goal-types/hooks/useGoalTypes"
import type { GoalTypeDto } from "@/features/goal-types/types"
import { GoalTypeDialog } from "./GoalTypeDialog"

const fade = { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0.18 } }

/**
 * Aba "Metas" das configurações: os tipos de meta das campanhas da empresa. Os três padrão (financeira,
 * conversão, acionamento) têm o realizado calculado; os novos (nome + tipo do valor) têm o realizado
 * informado na campanha. Editar e desativar; desativado não aparece em campanhas novas.
 */
export function GoalTypesTab() {
    const { can } = usePermissions()
    const canEdit = can("settings.goals.edit")
    const types = useGoalTypes()
    const save = useSaveGoalType()
    useGoalTypesRealtime()
    const [editing, setEditing] = useState<GoalTypeDto | "novo" | null>(null)

    return (
        <AnimatePresence mode="wait" initial={false}>
            {types.isLoading ? (
                <motion.div key="loading" {...fade} className="space-y-3" aria-busy="true" aria-label="Carregando os tipos de meta">
                    <Skeleton className="h-48 w-full" />
                </motion.div>
            ) : types.isError || !types.data ? (
                <motion.div key="error" {...fade}>
                    <ErrorState title="Não foi possível carregar os tipos de meta" description={apiErrorMessage(types.error, "Tente novamente.")} onRetry={() => void types.refetch()} />
                </motion.div>
            ) : (
                <motion.section key="content" {...fade} className="rounded-md border bg-card p-4" aria-labelledby="tipos-meta-title">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                            <h2 id="tipos-meta-title" className="text-sm font-semibold">
                                Tipos de meta
                            </h2>
                            <p className="mt-0.5 text-xs text-muted-foreground">Metas que podem ser escolhidas nas campanhas. O acompanhamento de cada campanha mostra meta × realizado.</p>
                        </div>
                        {canEdit && (
                            <Button type="button" size="sm" onClick={() => setEditing("novo")}>
                                <Plus className="mr-1.5 h-3.5 w-3.5" aria-hidden /> Novo tipo de meta
                            </Button>
                        )}
                    </div>
                    <motion.ul className="mt-3 divide-y">
                        <AnimatePresence initial={false}>
                            {types.data.map((item) => (
                                <motion.li key={item.id} layout="position" variants={listItem} initial="hidden" animate="visible" exit="exit" className="flex flex-wrap items-center gap-3 py-2.5" data-testid={`goal-type-${item.id}`}>
                                    <Target className={cn("h-4 w-4 shrink-0", item.ativo ? "text-primary" : "text-muted-foreground")} aria-hidden />
                                    <div className="min-w-0 flex-1">
                                        <p className="flex flex-wrap items-center gap-1.5 text-sm font-medium">
                                            {item.nome}
                                            <span className="text-xs font-normal text-muted-foreground">{GOAL_VALUE_TYPE_LABEL[item.tipoValor]}</span>
                                            {item.padrao && <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary">Padrão</span>}
                                            {!item.ativo && <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">Inativo</span>}
                                        </p>
                                        <p className="truncate text-xs text-muted-foreground">{item.metrica ? `Realizado calculado: ${GOAL_METRIC_DESCRIPTION[item.metrica].toLowerCase()}` : "Realizado informado na campanha"}</p>
                                    </div>
                                    {canEdit && (
                                        <div className="flex items-center gap-2">
                                            <Switch
                                                checked={item.ativo}
                                                aria-label={item.ativo ? `Desativar ${item.nome}` : `Ativar ${item.nome}`}
                                                disabled={item.id.startsWith("novo-")}
                                                onCheckedChange={(ativo) => save.mutate({ id: item.id, data: { ativo }, successMessage: ativo ? "Tipo de meta ativado." : "Tipo de meta desativado." })}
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
                    <GoalTypeDialog
                        open={editing !== null}
                        onOpenChange={(open) => !open && setEditing(null)}
                        goalType={editing === "novo" ? null : editing}
                        saving={save.isPending}
                        onSubmit={async (data) => {
                            const target = editing === "novo" ? null : editing
                            const result = await save.mutateAsync({ id: target?.id ?? null, data, successMessage: target ? "Tipo de meta atualizado." : "Tipo de meta incluído." }).catch(() => null)
                            return Boolean(result)
                        }}
                    />
                </motion.section>
            )}
        </AnimatePresence>
    )
}
