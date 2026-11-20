"use client"

import { useState } from "react"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { Target } from "lucide-react"
import { listItem } from "@/components/motion/presets"
import { IconButton } from "@/components/zaturno/button"
import { MoneyInput } from "@/components/crm/money-input"
import { Skeleton } from "@/components/zaturno/skeleton"
import { ErrorState } from "@/components/feedback/ErrorState"
import type { GoalValueType } from "@/features/goal-types/constants"
import { useCampaignGoals, useSetGoalProgress } from "../../hooks/useCampaignGoals"
import type { CampaignGoalProgressDto } from "../../types"
import { GoalProgress } from "../goals/GoalProgress"

const PREFIX: Record<GoalValueType, { prefix: string; decimals: number }> = { moeda: { prefix: "R$", decimals: 2 }, percentual: { prefix: "%", decimals: 1 }, numero: { prefix: "Nº", decimals: 0 } }

interface CampaignGoalsCardProps {
    campaignId: string
    /** Quem edita campanhas informa o realizado das metas personalizadas (depois da aprovação). */
    canEdit: boolean
    /** Antes da aprovação o público não está congelado: as metas calculadas ainda não têm realizado. */
    started: boolean
}

/** Metas × realizado da campanha (barra com ritmo esperado e status); personalizadas têm o realizado informado à mão. */
export function CampaignGoalsCard({ campaignId, canEdit, started }: CampaignGoalsCardProps) {
    const goals = useCampaignGoals(campaignId)
    if (goals.isLoading) return <Skeleton shape="rect" className="h-32" />
    if (goals.isError) return <ErrorState title="Não foi possível carregar as metas" onRetry={() => void goals.refetch()} />
    if (!goals.data?.length) return null
    return (
        <section aria-labelledby="campaign-goals-title" className="space-y-3 rounded-md border bg-card p-4 shadow-sm">
            <h2 id="campaign-goals-title" className="flex items-center gap-2 text-sm font-semibold">
                <Target className="h-4 w-4 text-primary" aria-hidden /> Metas da campanha
            </h2>
            {!started && <p className="text-xs text-muted-foreground">O realizado aparece depois que a campanha é aprovada.</p>}
            <ul className="space-y-3">
                <AnimatePresence initial={false}>
                    {goals.data.map((goal) => (
                        <motion.li key={goal.goalTypeId} variants={listItem} initial="hidden" animate="visible" exit="exit">
                            <GoalRow goal={goal} campaignId={campaignId} canEdit={canEdit && started && goal.manual} />
                        </motion.li>
                    ))}
                </AnimatePresence>
            </ul>
        </section>
    )
}

function GoalRow({ goal, campaignId, canEdit }: { goal: CampaignGoalProgressDto; campaignId: string; canEdit: boolean }) {
    const reduceMotion = useReducedMotion()
    const save = useSetGoalProgress(campaignId)
    const [editing, setEditing] = useState(false)
    const [draft, setDraft] = useState(goal.realizado ?? 0)

    return (
        <GoalProgress
            goal={goal}
            actions={
                canEdit && !editing ? (
                    <IconButton
                        icon="pencil"
                        size="sm"
                        label={`Informar o realizado de ${goal.nome}`}
                        onClick={() => {
                            setDraft(goal.realizado ?? 0)
                            setEditing(true)
                        }}
                    />
                ) : null
            }
        >
            <AnimatePresence initial={false}>
                {editing && (
                    <motion.form
                        key="edit"
                        initial={reduceMotion ? false : { opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: "auto" }}
                        exit={reduceMotion ? undefined : { opacity: 0, height: 0 }}
                        transition={{ duration: 0.2 }}
                        className="flex items-center gap-2 overflow-hidden pt-1"
                        onSubmit={(event) => {
                            event.preventDefault()
                            save.mutate({ goalTypeId: goal.goalTypeId, realizado: draft })
                            setEditing(false)
                        }}
                    >
                        <div className="flex-1">
                            <MoneyInput aria-label="Realizado" prefix={PREFIX[goal.tipoValor].prefix} decimals={PREFIX[goal.tipoValor].decimals} value={draft} onChange={setDraft} autoFocus />
                        </div>
                        <IconButton type="submit" icon="check" appearance="primary" label="Salvar realizado" disabled={save.isPending} />
                        <IconButton icon="x" label="Cancelar" onClick={() => setEditing(false)} />
                    </motion.form>
                )}
            </AnimatePresence>
        </GoalProgress>
    )
}
