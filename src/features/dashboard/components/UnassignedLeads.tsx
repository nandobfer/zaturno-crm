"use client"

import { AnimatePresence, motion } from "framer-motion"
import { listItem } from "@/components/motion/presets"
import { useFunnelBoard } from "@/features/funnel/hooks/useFunnelBoard"
import { AssigneeSelect } from "@/features/funnel/components/AssigneeSelect"
import type { CompanyMemberOption } from "@/features/companies/hooks/useCompanyDirectory"
import { useAssignUnassignedLead } from "../hooks/useTeam"
import type { TeamDto } from "../types"

interface UnassignedLeadsProps {
    leads: TeamDto["leadsSemResponsavel"]
    members: CompanyMemberOption[]
    canAssign: boolean
}

/** Leads sem responsável, atribuíveis sem sair do dashboard. */
export function UnassignedLeads({ leads, members, canAssign }: UnassignedLeadsProps) {
    const { assign } = useAssignUnassignedLead()
    const { labelOf } = useFunnelBoard()
    if (leads.length === 0) return <p className="py-4 text-center text-xs text-muted-foreground">Todos os leads têm responsável.</p>
    return (
        <ul className="divide-y" aria-label="Leads sem responsável">
            <AnimatePresence initial={false}>
                {leads.map((lead) => (
                    <motion.li key={lead.leadId} variants={listItem} initial="hidden" animate="visible" exit="exit" className="flex items-center gap-2 py-1.5 text-xs">
                        <span className="min-w-0 flex-1 truncate font-medium">{lead.razaoSocial}</span>
                        <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[10px] font-semibold">{labelOf(lead.etapa)}</span>
                        <div className="w-44 shrink-0">
                            <AssigneeSelect
                                value={null}
                                valueLabel={null}
                                members={members}
                                disabled={!canAssign}
                                onChange={(id, nome) => {
                                    if (id) void assign(lead.leadId, id, nome)
                                }}
                            />
                        </div>
                    </motion.li>
                ))}
            </AnimatePresence>
        </ul>
    )
}
