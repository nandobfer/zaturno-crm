"use client"

import { motion } from "framer-motion"
import { Sun } from "lucide-react"
import { listContainer } from "@/components/motion/presets"
import { EmptyState } from "@/components/feedback/EmptyState"
import { CadastroHeader } from "@/features/cadastros/components/CadastroHeader"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { brasiliaDay } from "@/features/offers/constants"
import { longDayLabel } from "@/features/agenda/utils/format"
import { useMyDayRealtime } from "../hooks/useMyDay"
import { DueTasksBlock } from "./DueTasksBlock"
import { MorningSummaryPreferencesCard } from "./MorningSummaryPreferencesCard"
import { TodayAppointmentsBlock } from "./TodayAppointmentsBlock"
import { WhoToServeBlock } from "./WhoToServeBlock"
import { VisitInProgressCard } from "@/features/visits/components/VisitInProgressCard"

/**
 * Tela Meu dia (issue #90, menu Vendas): por onde o vendedor começa. Compromissos de hoje e Tarefas até hoje
 * (Tarefas e Agenda) lado a lado; Quem atender hoje (Minha carteira) embaixo. Cada bloco só aparece com a
 * permissão dele, sempre sobre a própria carteira; tempo real pelas tarefas, compromissos e carteira. A visita
 * em andamento (Visitas e check-in, issue #51) fica em destaque no topo, com o Check-out.
 */
export function MyDayView() {
    const { can } = usePermissions()
    const today = brasiliaDay(new Date())
    const agenda = can("agenda.own")
    const portfolio = can("clients.portfolio")
    useMyDayRealtime()
    const day = longDayLabel(today)

    return (
        <div className="flex flex-col gap-6">
            <CadastroHeader title={PAGE_TITLES.myDay} description={`${day.charAt(0).toUpperCase()}${day.slice(1)}. Por onde começar hoje.`} />
            <VisitInProgressCard />
            <MorningSummaryPreferencesCard />
            {!agenda && !portfolio ? (
                <EmptyState icon={Sun} title="Nada para hoje." description="Peça acesso às Tarefas e Agenda ou à Minha carteira para ver o seu dia aqui." />
            ) : (
                <motion.div variants={listContainer} initial="hidden" animate="visible" className="flex flex-col gap-4">
                    {agenda && (
                        <div className="grid gap-4 lg:grid-cols-2">
                            <TodayAppointmentsBlock today={today} />
                            <DueTasksBlock today={today} />
                        </div>
                    )}
                    {portfolio && <WhoToServeBlock />}
                </motion.div>
            )}
        </div>
    )
}
