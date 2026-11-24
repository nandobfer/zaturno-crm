"use client"

import { useMemo } from "react"
import { urlFilterCodecs, useUrlFilters, type UrlFilterSchema } from "@/features/cadastros/hooks/useUrlFilters"
import { AGENDA_VIEWS } from "@/features/agenda/constants"
import { TASK_SITUATIONS } from "../schemas"
import type { TaskFilters } from "./useTasks"

/** Filtros da tela Tarefas na URL (padrões omitidos; a Situação abre em Todas, ZC-40). "Da equipe" só para quem pode; vendedor só na equipe. */
export const DEFAULT_TASK_FILTERS: TaskFilters = { visao: "minha", situacao: "todas", busca: "", vendedor: [], cliente: "" }

const SCHEMA: UrlFilterSchema<TaskFilters> = {
    visao: urlFilterCodecs.string(AGENDA_VIEWS),
    situacao: urlFilterCodecs.string(TASK_SITUATIONS),
    busca: urlFilterCodecs.string(),
    vendedor: urlFilterCodecs.strings(),
    cliente: urlFilterCodecs.string(),
}

export function useTaskFilters(canSeeTeam: boolean) {
    const [values, setValues, reset] = useUrlFilters(DEFAULT_TASK_FILTERS, SCHEMA)
    const filters = useMemo<TaskFilters>(() => {
        const visao = canSeeTeam ? values.visao : "minha"
        return { ...values, visao, vendedor: visao === "equipe" ? values.vendedor : [] }
    }, [canSeeTeam, values])
    return { filters, setFilters: setValues, reset }
}
