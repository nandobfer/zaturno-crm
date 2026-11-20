"use client"

import { AnimatePresence, motion } from "framer-motion"
import { Target } from "lucide-react"
import { listItem } from "@/components/motion/presets"
import { GoalProgress } from "@/features/campaigns/components/goals/GoalProgress"
import type { CampaignReportGoalDto } from "../../types"
import { formatValue } from "../../utils/format"
import { Section } from "../TabContent"
import { breakdownValue, GoalBreakdownTable } from "./GoalBreakdownTable"

/**
 * "Metas da campanha" na aba Por campanha: meta e realizado da campanha INTEIRA (os filtros da aba
 * não mudam), com a marca do ritmo esperado, o status e o detalhamento por filial/vendedor da
 * meta financeira e da meta de conversão.
 */
export function CampaignGoalsBlock({ metas }: { metas: CampaignReportGoalDto[] | null }) {
    if (!metas?.length) {
        return (
            <motion.p variants={listItem} initial="hidden" animate="visible" className="flex items-center gap-2 rounded-lg border bg-card p-4 text-sm text-muted-foreground" data-testid="campaign-goals-empty">
                <Target className="h-4 w-4" aria-hidden /> Esta campanha não tem metas.
            </motion.p>
        )
    }
    return (
        <Section
            title="Metas da campanha"
            description="Campanha inteira · os filtros da aba não mudam a meta nem o realizado"
            info="O traço na barra é o ritmo esperado para hoje: financeira e conversão pelos dias passados do período; acionamento pelo que o plano de envio previa até agora."
        >
            <ul className="space-y-4">
                <AnimatePresence initial={false}>
                    {metas.map((goal) => (
                        <motion.li key={goal.goalTypeId} variants={listItem} initial="hidden" animate="visible" exit="exit" className="space-y-2">
                            <GoalProgress goal={goal}>
                                {goal.detalhe?.filtro && goal.metrica && (goal.metrica === "financeira" || goal.metrica === "conversao") && (
                                    <p className="text-xs" data-testid="goal-current-filter">
                                        <span className="text-muted-foreground">Filtro atual: </span>
                                        <span className="font-medium">{goal.detalhe.filtro.rotulo}</span> · {breakdownValue(goal.detalhe.filtro, goal.metrica)}
                                        {goal.detalhe.filtro.participacao !== null && <span className="text-muted-foreground"> ({formatValue(goal.detalhe.filtro.participacao, "percent")} do realizado)</span>}
                                    </p>
                                )}
                            </GoalProgress>
                            {goal.detalhe && (goal.metrica === "financeira" || goal.metrica === "conversao") && <GoalBreakdownTable breakdown={goal.detalhe} metric={goal.metrica} label={goal.nome} />}
                        </motion.li>
                    ))}
                </AnimatePresence>
            </ul>
        </Section>
    )
}
