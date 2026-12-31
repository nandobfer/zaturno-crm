"use client"

import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { api } from "@/lib/api"
import type { ApiResponse, PaginatedResponse } from "@/lib/types/api"
import { isPusherClientAvailable } from "@/lib/pusher/client"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import type { MarketingLeadFilter } from "@/features/marketing/schemas"
import type { FunnelDto, LeadEventDto, LeadRowDto } from "../types"
import type { LeadTableFiltersBody } from "../schemas"
import type { TablePageSize } from "../utils/lead-table"
import { EMPTY_UNCLOSED_PARAMS, UNCLOSED_PARAM_KEYS } from "@/features/unclosed-quotes/utils/unclosed-params"

/**
 * Filtros do funil (na URL). Os da visão Lista (`etapa`, `parado`, `cotacao`, `janela`,
 * `ordem`, `pagina`) ficam no endereço também no Kanban, que os ignora: ao voltar para a Lista,
 * valem de novo.
 */
export interface FunnelFilters {
    busca: string
    filial: string[]
    campanha: string[]
    responsavel: string[]
    de: string
    ate: string
    quentes: string
    encerrada: string
    /** Origem publicitária (ZC-93), independente da campanha interna. */
    origem: string
    campanhaPub: string
    formularioPub: string
    interacao: string
    ordenar: string
    etapa: string[]
    parado: string
    cotacao: string
    janela: string
    ordem: string
    pagina: string
    /** Recortes de "Cotação: Não fechada": período, situação, motivo, produto e valor. */
    ncPeriodo: string
    ncDe: string
    ncAte: string
    ncSituacao: string[]
    ncMotivo: string[]
    ncProduto: string[]
    ncValorDe: string
    ncValorAte: string
}

export const DEFAULT_FUNNEL_FILTERS: FunnelFilters = {
    busca: "",
    filial: [],
    campanha: [],
    responsavel: [],
    de: "",
    ate: "",
    quentes: "",
    encerrada: "",
    origem: "",
    campanhaPub: "",
    formularioPub: "",
    interacao: "",
    ordenar: "ordem",
    etapa: [],
    parado: "",
    cotacao: "",
    janela: "",
    ordem: "",
    pagina: "",
    ...EMPTY_UNCLOSED_PARAMS,
}

/** Chaves que só a Lista usa (o Kanban não mostra nem aplica). */
export const LIST_ONLY_FILTER_KEYS = ["etapa", "parado", "cotacao", "janela", "ordem", "pagina", ...UNCLOSED_PARAM_KEYS] as const satisfies readonly (keyof FunnelFilters)[]

export const funnelKeys = {
    all: (slug: string) => ["funnel", slug] as const,
    board: (slug: string, filters: FunnelFilters) => ["funnel", slug, "board", filters] as const,
    table: (slug: string, params: Record<string, unknown>) => ["funnel", slug, "table", params] as const,
    events: (slug: string, leadId: string) => ["funnel", slug, "events", leadId] as const,
    quotes: (slug: string, leadId: string) => ["funnel", slug, "quotes", leadId] as const,
    quoteCatalog: (slug: string, leadId: string, busca: string, oferta: string, filialVendaId: string) => ["funnel", slug, "quote-catalog", leadId, busca, oferta, filialVendaId] as const,
    proposals: (slug: string, leadId: string) => ["funnel", slug, "proposals", leadId] as const,
    proposalTemplates: (slug: string, leadId: string) => ["funnel", slug, "proposal-templates", leadId] as const,
    proposalRecipients: (slug: string, leadId: string) => ["funnel", slug, "proposal-recipients", leadId] as const,
}

/** Recortes da origem publicitária no formato da API. */
function marketingParams(filters: FunnelFilters): MarketingLeadFilter {
    return {
        origemMarketing: (filters.origem || undefined) as MarketingLeadFilter["origemMarketing"],
        campanhaMarketing: filters.campanhaPub || undefined,
        formularioMarketing: filters.formularioPub || undefined,
        tipoInteracao: (filters.interacao || undefined) as MarketingLeadFilter["tipoInteracao"],
    }
}

export function funnelParams(filters: FunnelFilters) {
    return {
        busca: filters.busca || undefined,
        filial: filters.filial.length ? filters.filial.join(",") : undefined,
        campanha: filters.campanha.length ? filters.campanha.join(",") : undefined,
        responsavel: filters.responsavel.length ? filters.responsavel.join(",") : undefined,
        de: filters.de || undefined,
        ate: filters.ate || undefined,
        interesseMin: filters.quentes ? 4 : undefined,
        campanhaEncerrada: filters.encerrada === "sim" ? "sim" : undefined,
        ...marketingParams(filters),
        ordenar: filters.ordenar === "interesse" ? "interesse" : undefined,
    }
}

/** Filtros da lista no formato da API (corpo da seleção "todos do filtro" e da exportação). */
export function tableFilterBody(filters: FunnelFilters): LeadTableFiltersBody {
    const base = funnelParams(filters)
    return {
        busca: base.busca,
        filial: filters.filial.length ? filters.filial : undefined,
        campanha: filters.campanha.length ? filters.campanha : undefined,
        responsavel: filters.responsavel.length ? filters.responsavel : undefined,
        de: base.de,
        ate: base.ate,
        interesseMin: base.interesseMin,
        campanhaEncerrada: filters.encerrada === "sim" ? "sim" : undefined,
        ...marketingParams(filters),
        etapa: filters.etapa.length ? (filters.etapa as LeadTableFiltersBody["etapa"]) : undefined,
        parado: (filters.parado || undefined) as LeadTableFiltersBody["parado"],
        cotacao: (filters.cotacao || undefined) as LeadTableFiltersBody["cotacao"],
        janela: (filters.janela || undefined) as LeadTableFiltersBody["janela"],
        ordem: filters.ordem || undefined,
        ...(filters.cotacao === "nao_fechada" ? unclosedBody(filters) : {}),
    }
}

/** Recortes preenchidos, no formato da API (só valem com "Não fechada"). */
function unclosedBody(filters: FunnelFilters): Partial<LeadTableFiltersBody> {
    return {
        ncPeriodo: (filters.ncPeriodo || undefined) as LeadTableFiltersBody["ncPeriodo"],
        ncDe: filters.ncDe || undefined,
        ncAte: filters.ncAte || undefined,
        ncSituacao: filters.ncSituacao.length ? (filters.ncSituacao as LeadTableFiltersBody["ncSituacao"]) : undefined,
        ncMotivo: filters.ncMotivo.length ? (filters.ncMotivo as LeadTableFiltersBody["ncMotivo"]) : undefined,
        ncProduto: filters.ncProduto.length ? filters.ncProduto : undefined,
        ncValorDe: filters.ncValorDe ? Number(filters.ncValorDe) : undefined,
        ncValorAte: filters.ncValorAte ? Number(filters.ncValorAte) : undefined,
    }
}

export function tableParams(filters: FunnelFilters, porPagina: TablePageSize, campos: readonly string[], unclosedColumn = false) {
    const base = funnelParams(filters)
    const unclosed = filters.cotacao === "nao_fechada" ? unclosedQueryParams(filters) : {}
    return {
        ...base,
        ordenar: undefined,
        etapa: filters.etapa.length ? filters.etapa.join(",") : undefined,
        parado: filters.parado || undefined,
        cotacao: filters.cotacao || undefined,
        janela: filters.janela || undefined,
        ordem: filters.ordem || undefined,
        campos: campos.length ? campos.join(",") : undefined,
        ...unclosed,
        ncColuna: unclosedColumn ? "1" : undefined,
        pagina: Number(filters.pagina) > 1 ? Number(filters.pagina) : 1,
        porPagina,
    }
}

/** Recortes na query string (listas separadas por vírgula; vazio = omitido). */
function unclosedQueryParams(filters: FunnelFilters) {
    return {
        ncPeriodo: filters.ncPeriodo || undefined,
        ncDe: filters.ncDe || undefined,
        ncAte: filters.ncAte || undefined,
        ncSituacao: filters.ncSituacao.length ? filters.ncSituacao.join(",") : undefined,
        ncMotivo: filters.ncMotivo.length ? filters.ncMotivo.join(",") : undefined,
        ncProduto: filters.ncProduto.length ? filters.ncProduto.join(",") : undefined,
        ncValorDe: filters.ncValorDe || undefined,
        ncValorAte: filters.ncValorAte || undefined,
    }
}

export interface FunnelTablePage {
    items: LeadRowDto[]
    total: number
    page: number
    totalPages: number
    /** "Não fechada" sem histórico de compras: quem comprou depois da cotação não saiu da lista. */
    cotacaoCompraIgnorada: boolean
}

/** Visão Lista: página no servidor (filtros, ordenação e escopo aplicados lá). */
export function useFunnelTable(filters: FunnelFilters, porPagina: TablePageSize, campos: readonly string[], enabled = true, unclosedColumn = false) {
    const slug = useCompanySlug()
    const params = tableParams(filters, porPagina, campos, unclosedColumn)
    return useQuery({
        queryKey: funnelKeys.table(slug, params),
        queryFn: async (): Promise<FunnelTablePage> => {
            const body = (await api.get<PaginatedResponse<LeadRowDto>>(`/${slug}/leads/table`, { params })).data
            const items = unwrapApi(body)
            return { items, total: body.pagination?.total ?? items.length, page: body.pagination?.page ?? params.pagina, totalPages: body.pagination?.totalPages ?? 1, cotacaoCompraIgnorada: body.meta?.cotacaoCompraIgnorada === true }
        },
        placeholderData: keepPreviousData,
        enabled: enabled && Boolean(slug),
        refetchInterval: () => (isPusherClientAvailable() ? false : POLLING_MS),
    })
}

/** Sem Pusher, a tela faz polling a cada 30 s (contracts/realtime.md). */
const POLLING_MS = 30_000

export function useFunnel(filters: FunnelFilters, enabled = true) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: funnelKeys.board(slug, filters),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<FunnelDto>>(`/${slug}/leads`, { params: funnelParams(filters) })).data),
        placeholderData: keepPreviousData,
        enabled: enabled && Boolean(slug),
        refetchInterval: () => (isPusherClientAvailable() ? false : POLLING_MS),
    })
}

export function useLeadEvents(leadId: string | null | undefined) {
    const slug = useCompanySlug()
    return useQuery({
        queryKey: funnelKeys.events(slug, leadId ?? ""),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<LeadEventDto[]>>(`/${slug}/leads/${leadId}/events`)).data),
        enabled: Boolean(slug && leadId),
    })
}
