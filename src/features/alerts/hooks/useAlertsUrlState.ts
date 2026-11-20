"use client"

import { useMemo } from "react"
import { useSearchParams } from "next/navigation"
import { urlFilterCodecs, useUrlFilters, type UrlFilterSchema } from "@/features/cadastros/hooks/useUrlFilters"
import { ACTIVE_ALERT_TYPES, ALERT_TABS, ALERT_VIEWS, type ActiveAlertType, type AlertTab, type AlertView } from "../constants"

export interface AlertsUrlState {
    aba: AlertTab
    visao: AlertView
    /** Vazio = "Todos os tipos". */
    tipo: ActiveAlertType | ""
    /** Só na visão Equipe; `sem` = sem responsável. */
    responsavel: string
    /** Alerta selecionado; vazio = o primeiro da lista. */
    alerta: string
}

const DEFAULTS: AlertsUrlState = { aba: "abertos", visao: "meus", tipo: "", responsavel: "", alerta: "" }

const SCHEMA: UrlFilterSchema<AlertsUrlState> = {
    aba: urlFilterCodecs.string(ALERT_TABS),
    visao: urlFilterCodecs.string(ALERT_VIEWS),
    tipo: urlFilterCodecs.string<ActiveAlertType | "">(["", ...ACTIVE_ALERT_TYPES]),
    responsavel: urlFilterCodecs.string(),
    alerta: urlFilterCodecs.string(),
}

/** Estado da tela Alertas na URL (padrões omitidos), para compartilhar o link. Equipe só para quem pode. */
export function useAlertsUrlState(canSeeTeam: boolean) {
    // Busca da navegação: o clique no sino (router.push) com a tela já aberta troca a seleção.
    const search = useSearchParams()?.toString() ?? ""
    const [values, setValues] = useUrlFilters(DEFAULTS, SCHEMA, undefined, search)
    const state = useMemo(() => {
        const visao: AlertView = canSeeTeam ? values.visao : "meus"
        return { ...values, visao, responsavel: visao === "equipe" ? values.responsavel : "" }
    }, [canSeeTeam, values])
    // Trocar aba, visão ou filtro desfaz a seleção (o detalhe passa ao primeiro da nova lista).
    const setState = (next: Partial<AlertsUrlState>) => setValues({ ...state, ...next, ...("alerta" in next ? {} : { alerta: "" }), ...(next.visao === "meus" ? { responsavel: "" } : {}) })
    return { state, setState }
}
