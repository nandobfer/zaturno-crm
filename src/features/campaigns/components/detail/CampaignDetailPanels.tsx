"use client"

import { motion } from "framer-motion"
import { fadeUp } from "@/components/motion/presets"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import type { CampaignDetailDto } from "../../types"
import { CampaignGoalsCard } from "./CampaignGoalsCard"
import { CampaignHistory } from "./CampaignHistory"
import { CampaignRulesCard } from "./CampaignRulesCard"

const STARTED = ["agendada", "em_disparo", "pausada", "concluida", "abortada"]

/**
 * Painéis do detalhe da campanha: metas × realizado, regras e o histórico de aprovação. A Cobertura do
 * estoque fica só no Confirmar e na aprovação (`CampaignSummary`, issue #153): aqui ela repetia o bloco.
 */
export function CampaignDetailPanels({ campaign }: { campaign: CampaignDetailDto }) {
    const { can } = usePermissions()
    const hasGoals = (campaign.input.metas ?? []).length > 0
    const hasRules = campaign.regras.trim().length > 0
    const hasHistory = campaign.historico.length > 1
    if (!hasGoals && !hasRules && !hasHistory) return null
    return (
        <motion.div variants={fadeUp} initial="hidden" animate="visible" className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
            {(hasGoals || hasRules) && (
                <div className="space-y-4">
                    {hasGoals && <CampaignGoalsCard campaignId={campaign.id} canEdit={can("campaigns.edit")} started={STARTED.includes(campaign.statusGravado)} />}
                    {hasRules && <CampaignRulesCard regras={campaign.regras} periodo={campaign.periodo} />}
                </div>
            )}
            {hasHistory && <CampaignHistory items={campaign.historico} className="rounded-md border bg-card p-4 shadow-sm" />}
        </motion.div>
    )
}
