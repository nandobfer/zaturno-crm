"use client"

import { AnimatePresence, motion } from "framer-motion"
import { listItem } from "@/components/motion/presets"
import { ErrorState } from "@/components/feedback/ErrorState"
import { GoalProgress } from "@/features/campaigns/components/goals/GoalProgress"
import { formatGoalValue } from "@/features/goal-types/constants"
import type { CampaignGoalProgressDto } from "@/features/campaigns/types"
import { useMyCampaignGoals } from "../hooks/useMyCampaignGoals"
import type { MyCampaignGoalsDto } from "../types"
import { formatValue } from "../utils/format"
import { Section } from "./TabContent"

type Campaign = MyCampaignGoalsDto["campanhas"][number]

const fullDay = (day: string | null) => (day ? `${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)}` : "—")

/** Contribuição do vendedor: só na meta financeira e na meta de conversão. */
function contribution(goal: CampaignGoalProgressDto, voce: Campaign["voce"]): string | null {
    if (goal.metrica === "financeira") return `Você: ${formatGoalValue(voce.valor, "moeda")}`
    if (goal.metrica === "conversao") return `Você: ${formatValue(voce.convertidos)} ${voce.convertidos === 1 ? "cliente convertido" : "clientes convertidos"}`
    return null
}

/**
 * "Metas das campanhas" em Meus resultados: campanhas em andamento com clientes da minha carteira,
 * com a meta e o realizado da campanha inteira e só a MINHA contribuição. Sem campanhas, não aparece.
 */
export function MyCampaignGoals() {
    const query = useMyCampaignGoals()
    if (query.isError) return <ErrorState title="Não foi possível carregar as metas das campanhas" onRetry={() => void query.refetch()} />
    const campaigns = query.data?.campanhas ?? []
    return (
        <AnimatePresence initial={false}>
            {campaigns.length > 0 && (
                <motion.div key="my-campaign-goals" variants={listItem} initial="hidden" animate="visible" exit="exit">
                    <Section title="Metas das campanhas" description="Campanhas em andamento com clientes da sua carteira · meta e realizado da campanha inteira">
                        <ul className="space-y-4">
                            <AnimatePresence initial={false}>
                                {campaigns.map((campaign) => (
                                    <motion.li key={campaign.id} variants={listItem} initial="hidden" animate="visible" exit="exit" className="space-y-2 border-b pb-4 last:border-b-0 last:pb-0" data-campaign={campaign.id}>
                                        <p className="text-sm font-semibold">
                                            <span className="text-muted-foreground">{campaign.codigo}</span> · {campaign.nome}
                                            <span className="ml-2 text-[11px] font-normal text-muted-foreground">
                                                {fullDay(campaign.periodo.inicio)} a {fullDay(campaign.periodo.fim)}
                                            </span>
                                        </p>
                                        {campaign.metas.map((goal) => {
                                            const mine = contribution(goal, campaign.voce)
                                            return (
                                                <GoalProgress key={goal.goalTypeId} goal={goal}>
                                                    {mine && (
                                                        <p className="text-xs font-medium text-primary" data-testid="goal-contribution">
                                                            {mine}
                                                        </p>
                                                    )}
                                                </GoalProgress>
                                            )
                                        })}
                                    </motion.li>
                                ))}
                            </AnimatePresence>
                        </ul>
                    </Section>
                </motion.div>
            )}
        </AnimatePresence>
    )
}
