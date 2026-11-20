"use client"

import { useMemo } from "react"
import { urlFilterCodecs, useUrlFilters, type UrlFilterSchema } from "@/features/cadastros/hooks/useUrlFilters"
import { brasiliaDay } from "@/features/offers/constants"
import { AGENDA_VIEWS, type AgendaView } from "../constants"
import { weekDays } from "../utils/brasilia-time"

export const AGENDA_MODES = ["dia", "semana"] as const
export type AgendaMode = (typeof AGENDA_MODES)[number]

export interface AgendaUrlState {
    visao: AgendaView
    vendedor: string[]
    modo: AgendaMode
    /** Dia de referência (`YYYY-MM-DD`); vazio = hoje. */
    data: string
}

const DEFAULTS: AgendaUrlState = { visao: "minha", vendedor: [], modo: "semana", data: "" }

const SCHEMA: UrlFilterSchema<AgendaUrlState> = {
    visao: urlFilterCodecs.string(AGENDA_VIEWS),
    vendedor: urlFilterCodecs.strings(),
    modo: urlFilterCodecs.string(AGENDA_MODES),
    data: urlFilterCodecs.string(),
}

/** Estado da Agenda na URL (padrões omitidos): visão, vendedor (só na equipe), Dia/Semana e o dia de referência. */
export function useAgendaUrlState(canSeeTeam: boolean) {
    const [values, setValues] = useUrlFilters(DEFAULTS, SCHEMA)
    const today = brasiliaDay(new Date())
    const state = useMemo(() => {
        const visao: AgendaView = canSeeTeam ? values.visao : "minha"
        const day = /^\d{4}-\d{2}-\d{2}$/.test(values.data) ? values.data : today
        const days = values.modo === "dia" ? [day] : weekDays(day)
        return { ...values, visao, vendedor: visao === "equipe" ? values.vendedor : [], day, days, today }
    }, [canSeeTeam, today, values])
    // Hoje fica fora da URL (padrão).
    const setState = (next: Partial<AgendaUrlState>) => setValues({ ...values, ...next, ...(next.data === today ? { data: "" } : {}) })
    return { state, setState }
}
