"use client"
import { useRef } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { api } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { useUrlFilters, urlFilterCodecs } from "@/features/cadastros/hooks/useUrlFilters"
import { marketingKeys } from "./useMarketing"
import type { Report, View } from "../dashboard/query"
import type { History } from "../reconciliation/query"
import { periods, indicators } from "../dashboard/schemas"
import { DELIVERY_STATUSES } from "../conversions/constants"
import { DELIVERY_MODES } from "../conversions/destination-contract"
const defaults = {
    periodo: "trinta",
    criterio: "primeira",
    inicio: "",
    fim: "",
    origem: "",
    campanha: "",
    plataforma: "",
    canal: "",
    destino: "",
    regional: "",
    filial: "",
    responsavel: "",
    etapa: "",
    evento: "",
    situacao: "",
    modo: "",
    motivo: "",
    recuperavel: "",
    indicador: "",
    page: "1",
    semana: "",
}
export type Values = typeof defaults
export type Change = (next: Partial<Values>) => void
const schema = Object.fromEntries(Object.keys(defaults).map((k) => [k, urlFilterCodecs.string()])) as Record<
    keyof Values,
    ReturnType<typeof urlFilterCodecs.string<string>>
>
schema.periodo = urlFilterCodecs.string<string>(Object.keys(periods))
schema.criterio = urlFilterCodecs.string<string>(["primeira", "ultima"])
schema.indicador = urlFilterCodecs.string<string>(Object.keys(indicators))
schema.situacao = urlFilterCodecs.string<string>(DELIVERY_STATUSES)
schema.modo = urlFilterCodecs.string<string>(DELIVERY_MODES)
export const usePanelFilters = () => useUrlFilters(defaults, schema)
export function useReport<T extends View | "reconciliations" | `reconciliations/${string}`>(path: T, f: Values, enabled = true) {
    const slug = useCompanySlug(),
        last = useRef(""),
        cache = useQueryClient()
    const params = Object.fromEntries(Object.entries(f).filter(([k, v]) => v && k !== "semana"))
    const key = JSON.stringify([slug, path, params])
    type Data = T extends View ? Report : History
    const queryKey = [...marketingKeys.all(slug), "dashboard", path, params]
    return useQuery({
        queryKey,
        enabled: !!slug && enabled && (f.periodo !== "personalizado" || !!(f.inicio && f.fim && f.fim >= f.inicio)),
        retry: false,
        queryFn: async ({ signal }) => {
            const interacao = last.current === key || (!last.current && cache.getQueryData(queryKey)) ? "automatica" : last.current ? "filtro" : "abertura"
            const result = unwrapApi((await api.get<ApiResponse<Data>>(`/${slug}/marketing/${path}`, { signal, params: { ...params, interacao } })).data)
            last.current = key
            return result
        },
    })
}
