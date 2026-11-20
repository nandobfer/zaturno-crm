"use client"

import { AnimatePresence, motion } from "framer-motion"
import { ChevronLeft, ChevronRight, UserCheck } from "lucide-react"
import { Button } from "@/components/ui/button"
import { OptionTabs } from "@/components/crm/option-tabs"
import { CadastroMultiSelect } from "@/features/cadastros/components/CadastroMultiSelect"
import type { CompanyMemberOption } from "@/features/companies/hooks/useCompanyDirectory"
import { AGENDA_VIEW_LABELS, AGENDA_VIEWS, type AgendaView } from "../constants"
import type { AgendaMode, AgendaUrlState } from "../hooks/useAgendaUrlState"
import { shiftDay } from "../utils/brasilia-time"
import { fullDay, longDayLabel } from "../utils/format"

interface AgendaToolbarProps {
    state: AgendaUrlState & { day: string; days: string[]; today: string }
    onChange: (next: Partial<AgendaUrlState>) => void
    canSeeTeam: boolean
    members: CompanyMemberOption[]
}

const MODE_OPTIONS = [
    { value: "dia" as const, label: "Dia" },
    { value: "semana" as const, label: "Semana" },
]
const VIEW_OPTIONS = AGENDA_VIEWS.map((value) => ({ value, label: AGENDA_VIEW_LABELS[value] }))

/** Navegação da Agenda: Hoje, anterior/próximo, Dia/Semana, Minha/Da equipe e vendedor (só na equipe). */
export function AgendaToolbar({ state, onChange, canSeeTeam, members }: AgendaToolbarProps) {
    const step = state.modo === "dia" ? 1 : 7
    const label = state.modo === "dia" ? longDayLabel(state.day) : `${fullDay(state.days[0]!)} a ${fullDay(state.days[state.days.length - 1]!)}`
    const team = state.visao === "equipe"
    return (
        <div className="flex flex-wrap items-center gap-3 rounded-md border bg-card p-3">
            <div className="flex items-center gap-1">
                <Button type="button" variant="outline" size="sm" onClick={() => onChange({ data: state.today })} disabled={state.day === state.today}>
                    Hoje
                </Button>
                <Button type="button" variant="ghost" size="icon" className="h-8 w-8" aria-label={state.modo === "dia" ? "Dia anterior" : "Semana anterior"} onClick={() => onChange({ data: shiftDay(state.day, -step) })}>
                    <ChevronLeft className="h-4 w-4" aria-hidden />
                </Button>
                <Button type="button" variant="ghost" size="icon" className="h-8 w-8" aria-label={state.modo === "dia" ? "Próximo dia" : "Próxima semana"} onClick={() => onChange({ data: shiftDay(state.day, step) })}>
                    <ChevronRight className="h-4 w-4" aria-hidden />
                </Button>
            </div>
            <AnimatePresence mode="wait" initial={false}>
                <motion.span key={label} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.15 }} className="min-w-0 flex-1 truncate text-sm font-semibold first-letter:uppercase" aria-live="polite">
                    {label}
                </motion.span>
            </AnimatePresence>
            <OptionTabs<AgendaMode> aria-label="Visão da Agenda" options={MODE_OPTIONS} value={state.modo} onChange={(modo) => onChange({ modo })} className="h-9 items-center" />
            {canSeeTeam && <OptionTabs<AgendaView> aria-label="Agenda" options={VIEW_OPTIONS} value={state.visao} onChange={(visao) => onChange({ visao, vendedor: visao === "equipe" ? state.vendedor : [] })} className="h-9 items-center" />}
            <AnimatePresence initial={false}>
                {team && (
                    <motion.div key="vendedor" initial={{ opacity: 0, width: 0 }} animate={{ opacity: 1, width: "auto" }} exit={{ opacity: 0, width: 0 }} transition={{ duration: 0.2 }} className="min-w-[180px] overflow-hidden">
                        <CadastroMultiSelect
                            options={members.map((member) => ({ value: member.id, label: member.nome }))}
                            selected={state.vendedor}
                            onSelect={(vendedor) => onChange({ vendedor })}
                            placeholder="Todos os vendedores"
                            icon={UserCheck}
                            searchable
                            searchPlaceholder="Buscar vendedor..."
                        />
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    )
}
