import { format } from "date-fns"
import { ptBR } from "date-fns/locale"
import { labelOf, type FunnelBoardDto } from "@/features/funnel/board"
import { inGender } from "../constants"
import type { ClientDocumentDto, ClientProposalDto, ClientQuoteDto, DocumentCancellationDto, ProposalDto } from "../types"
import { documentTitle } from "./proposal-text"

/**
 * Regras puras do histórico de documentos (cotações e propostas) na página do cliente: cards,
 * contagem da aba, status único, versões agrupadas, filtros, paginação e textos.
 * - Vigente: cotação não cancelada; proposta na versão mais recente, nem substituída nem cancelada.
 * - Os cards e a contagem valem para o cliente inteiro (os filtros mudam só a tabela).
 * - As canceladas só aparecem e contam com a configuração efetiva ligada (`exibirCanceladas`); a
 *   contagem da aba nunca as inclui.
 */

export const HISTORY_PAGE_SIZE = 25

export const HISTORY_CATEGORIES = ["todas", "propostas", "cotacoes"] as const
export type HistoryCategory = (typeof HISTORY_CATEGORIES)[number]
export const HISTORY_CATEGORY_LABEL: Record<HistoryCategory, string> = { todas: "Todas", propostas: "Proposta", cotacoes: "Cotação" }

/** Opções do filtro Status (multiselect); "Canceladas" só com a configuração efetiva ligada. */
export const HISTORY_STATUSES = ["aguardando", "aprovadas", "reprovadas", "vencidas", "substituidas", "canceladas"] as const
export type HistoryStatus = (typeof HISTORY_STATUSES)[number]
export const HISTORY_STATUS_LABEL: Record<HistoryStatus, string> = {
    aguardando: "Aguardando cliente",
    aprovadas: "Aprovadas",
    reprovadas: "Reprovadas",
    vencidas: "Vencidas",
    substituidas: "Substituídas",
    canceladas: "Canceladas",
}

/** Status único de cada documento, pela prioridade Cancelada > Substituída > Aprovada > Reprovada > Vencida > Aguardando. */
export type DocumentStatus = "cancelada" | "substituida" | "aprovada" | "reprovada" | "vencida" | "aguardando"
const STATUS_FILTER: Record<DocumentStatus, HistoryStatus> = {
    cancelada: "canceladas",
    substituida: "substituidas",
    aprovada: "aprovadas",
    reprovada: "reprovadas",
    vencida: "vencidas",
    aguardando: "aguardando",
}
const STATUS_LABEL: Record<DocumentStatus, string> = {
    cancelada: "Cancelada",
    substituida: "Substituída",
    aprovada: "Aprovada",
    reprovada: "Reprovada",
    vencida: "Vencida",
    aguardando: "Aguardando cliente",
}

export interface HistoryFilters {
    categoria: HistoryCategory
    status: HistoryStatus[]
    /** Período da data de envio (sem envio, a de criação), `AAAA-MM-DD`; vazio = qualquer data. */
    envioDe: string
    envioAte: string
    /** Período do vencimento; documento sem vencimento sai com o filtro ativo. */
    vencDe: string
    vencAte: string
}

export const DEFAULT_HISTORY_FILTERS: HistoryFilters = { categoria: "todas", status: [], envioDe: "", envioAte: "", vencDe: "", vencAte: "" }

export interface HistorySummary {
    vigentes: number
    aprovadas: number
    valorAprovado: number
    reprovadas: number
    aguardando: number
    /** `null` com a configuração desligada (o card some). */
    canceladas: { cotacoes: number; propostas: number } | null
}

type QuoteItem = Pick<ClientQuoteDto, "tipo" | "situacao" | "total">
type ProposalItem = Pick<ClientProposalDto, "tipo" | "atual" | "substituida" | "cancelada" | "resposta" | "total" | "categoria">
type HistoryItem = QuoteItem | ProposalItem

const isQuote = (item: HistoryItem): item is QuoteItem => item.tipo === "cotacao"

/** Versão vigente de uma proposta: a mais recente do documento, sem cancelamento da cotação de origem. */
export const isCurrentDocument = (item: Pick<ProposalDto, "atual" | "substituida" | "cancelada">) => item.atual && !item.substituida && !item.cancelada

/** Cotação ou proposta cancelada (some de tudo com a configuração desligada). */
export const isCancelledEntry = (item: HistoryItem) => (isQuote(item) ? item.situacao === "cancelada" : item.cancelada)

/** Documento vigente (conta nos cards e na aba). */
export const isCurrentEntry = (item: HistoryItem) => (isQuote(item) ? item.situacao !== "cancelada" : isCurrentDocument(item))

export function summarizeHistory(items: readonly HistoryItem[], options: { exibirCanceladas: boolean }): HistorySummary {
    const summary: HistorySummary = { vigentes: 0, aprovadas: 0, valorAprovado: 0, reprovadas: 0, aguardando: 0, canceladas: options.exibirCanceladas ? { cotacoes: 0, propostas: 0 } : null }
    for (const item of items) {
        if (!isCurrentEntry(item)) {
            // Canceladas: só a última versão de cada documento.
            if (summary.canceladas && isQuote(item) && item.situacao === "cancelada") summary.canceladas.cotacoes += 1
            else if (summary.canceladas && !isQuote(item) && item.cancelada && item.atual) summary.canceladas.propostas += 1
            continue
        }
        summary.vigentes += 1
        const situacao = isQuote(item) ? item.situacao : item.resposta.situacao
        if (situacao === "aprovada") {
            summary.aprovadas += 1
            summary.valorAprovado += item.total
        } else if (situacao === "reprovada") summary.reprovadas += 1
        else summary.aguardando += 1
    }
    summary.valorAprovado = Math.round(summary.valorAprovado * 100) / 100
    return summary
}

/** Contagem da aba: só as vigentes (nunca as canceladas). */
export const historyCount = (items: readonly HistoryItem[]) => summarizeHistory(items, { exibirCanceladas: false }).vigentes

/** Tira as canceladas quando a configuração efetiva está desligada. */
export function visibleHistory<T extends HistoryItem>(items: readonly T[], exibirCanceladas: boolean): T[] {
    return exibirCanceladas ? [...items] : items.filter((item) => !isCancelledEntry(item))
}

/**
 * Status único do documento. Cotação: a situação (aberta de lead Perdido = Reprovada); aberta com o
 * vencimento do último envio no passado = Vencida. Proposta: Cancelada > Substituída > resultado >
 * Vencida (só sem resultado) > Aguardando cliente.
 */
export function documentStatus(doc: ClientDocumentDto, now: Date = new Date()): DocumentStatus {
    if (doc.tipo === "cotacao") {
        if (doc.situacao === "aguardando" && doc.vencimento && new Date(doc.vencimento).getTime() < now.getTime()) return "vencida"
        return doc.situacao
    }
    if (doc.cancelada) return "cancelada"
    if (doc.substituida || !doc.atual) return "substituida"
    if (doc.resposta.situacao === "aprovada") return "aprovada"
    if (doc.resposta.situacao === "reprovada") return "reprovada"
    return doc.vencida ? "vencida" : "aguardando"
}

/** Rótulo do status no gênero do documento ("Aprovado" para "o orçamento"). */
export function documentStatusLabel(doc: ClientDocumentDto, status: DocumentStatus): string {
    return doc.tipo === "proposta" ? inGender(STATUS_LABEL[status], doc.categoria.artigo) : STATUS_LABEL[status]
}

export type SecondaryChip = "desatualizada" | "nao_enviada"

/** Chips menores ao lado do status: "Desatualizada" (só a vigente) e "Não enviada". */
export function secondaryChips(doc: ClientDocumentDto, status: DocumentStatus): SecondaryChip[] {
    const chips: SecondaryChip[] = []
    if (doc.tipo === "proposta" && doc.desatualizada && status !== "cancelada" && status !== "substituida") chips.push("desatualizada")
    if (doc.naoEnviada && status !== "cancelada") chips.push("nao_enviada")
    return chips
}

export interface HistoryGroup {
    key: string
    /** Cotação ou a versão mais recente da proposta. */
    principal: ClientDocumentDto
    /** Versões anteriores da proposta, da mais nova para a mais antiga. */
    anteriores: ClientDocumentDto[]
}

/** Data da coluna "Data de envio": o último envio ou, sem envio, a criação. */
export const sentOrCreatedAt = (doc: ClientDocumentDto) => doc.enviadaEm ?? doc.criadaEm

const versionOf = (doc: ClientDocumentDto) => (doc.tipo === "proposta" ? doc.versao : 0)

/** Uma linha por cotação e por documento de proposta (versões agrupadas), pela data de envio decrescente. */
export function groupVersions(items: readonly ClientDocumentDto[]): HistoryGroup[] {
    const byKey = new Map<string, ClientDocumentDto[]>()
    for (const item of items) byKey.set(item.documentoKey, [...(byKey.get(item.documentoKey) ?? []), item])
    const groups = [...byKey.entries()].map(([key, docs]) => {
        const sorted = [...docs].sort((a, b) => versionOf(b) - versionOf(a))
        return { key, principal: sorted[0]!, anteriores: sorted.slice(1) }
    })
    return groups.sort((a, b) => sentOrCreatedAt(b.principal).localeCompare(sentOrCreatedAt(a.principal)))
}

/** Dia local (`AAAA-MM-DD`) de uma data ISO. */
const localDay = (value: string) => format(new Date(value), "yyyy-MM-dd")

function inRange(value: string | null, de: string, ate: string): boolean {
    if (!de && !ate) return true
    if (!value) return false
    const dayValue = localDay(value)
    return (!de || dayValue >= de) && (!ate || dayValue <= ate)
}

export interface HistoryFilterContext {
    exibirCanceladas: boolean
    /** Quem vê só um tipo não tem o filtro Categoria. */
    tipos: { cotacoes: boolean; propostas: boolean }
}

/** "Canceladas" com a configuração desligada sai; Categoria sem os dois tipos vira Todas. */
export function effectiveFilters(filters: HistoryFilters, context: HistoryFilterContext): HistoryFilters {
    const both = context.tipos.cotacoes && context.tipos.propostas
    return {
        ...filters,
        categoria: both ? filters.categoria : "todas",
        status: context.exibirCanceladas ? filters.status : filters.status.filter((status) => status !== "canceladas"),
    }
}

export const hasActiveFilters = (filters: HistoryFilters) => JSON.stringify({ ...filters, status: [...filters.status].sort() }) !== JSON.stringify(DEFAULT_HISTORY_FILTERS)

function matchesBase(doc: ClientDocumentDto, filters: HistoryFilters): boolean {
    if (filters.categoria === "cotacoes" && doc.tipo !== "cotacao") return false
    if (filters.categoria === "propostas" && doc.tipo !== "proposta") return false
    return inRange(sentOrCreatedAt(doc), filters.envioDe, filters.envioAte) && inRange(doc.vencimento, filters.vencDe, filters.vencAte)
}

const matchesStatus = (doc: ClientDocumentDto, filters: HistoryFilters, now: Date) => filters.status.length === 0 || filters.status.includes(STATUS_FILTER[documentStatus(doc, now)])

export interface HistoryGroupView extends HistoryGroup {
    /** Entrou pela opção Substituídas: as versões anteriores já aparecem abertas. */
    autoExpand: boolean
}

/**
 * Filtra os grupos pela versão mais recente. Com "Substituídas", entram também os grupos com versão
 * anterior que atende aos demais filtros, já abertos.
 */
export function filterGroups(groups: readonly HistoryGroup[], filters: HistoryFilters, now: Date = new Date()): HistoryGroupView[] {
    const wantsReplaced = filters.status.includes("substituidas")
    return groups.flatMap((group) => {
        const replaced = wantsReplaced && group.anteriores.some((doc) => matchesBase(doc, filters) && documentStatus(doc, now) === "substituida")
        const principal = matchesBase(group.principal, filters) && matchesStatus(group.principal, filters, now)
        return principal || replaced ? [{ ...group, autoExpand: replaced }] : []
    })
}

/** Página pedida (fora do intervalo vira a mais próxima) e as linhas dela. */
export function paginate<T>(items: readonly T[], page: number, size: number = HISTORY_PAGE_SIZE): { items: T[]; page: number; totalPages: number } {
    const totalPages = Math.max(1, Math.ceil(items.length / size))
    const current = Math.min(Math.max(1, Math.floor(page) || 1), totalPages)
    return { items: items.slice((current - 1) * size, current * size), page: current, totalPages }
}

/** Parâmetros antigos (links já compartilhados): `tipo`, `situacao` e `resultado`. */
export interface LegacyHistoryParams {
    tipo: string
    situacao: string
    resultado: string
}

const LEGACY_STATUS: Record<string, HistoryStatus> = { aguardando: "aguardando", aprovadas: "aprovadas", reprovadas: "reprovadas", canceladas: "canceladas" }

/** Converte os parâmetros antigos para `categoria`/`status` quando os novos não foram escolhidos. */
export function migrateLegacyFilters(filters: HistoryFilters, legacy: LegacyHistoryParams): HistoryFilters {
    const categoria = filters.categoria === "todas" && (legacy.tipo === "cotacoes" || legacy.tipo === "propostas") ? legacy.tipo : filters.categoria
    const old = LEGACY_STATUS[legacy.situacao] ?? LEGACY_STATUS[legacy.resultado]
    const status = filters.status.length === 0 && old ? [old] : filters.status
    return { ...filters, categoria, status }
}

const day = (value: string) => format(new Date(value), "dd/MM/yyyy", { locale: ptBR })

/** "Proposta nº 000124 · v2". */
export const documentLabel = (item: Pick<ProposalDto, "categoria" | "numero" | "versao">) => documentTitle(item.categoria.titulo, item.numero, item.versao)

/** Identificação da linha: "Cotação COT-000001" ou "Proposta nº 000124 · v2". */
export const documentName = (doc: ClientDocumentDto) => (doc.tipo === "cotacao" ? `Cotação ${doc.codigo}` : documentLabel(doc))

export const formatDay = (value: string | null) => (value ? day(value) : "—")

/** Causa do cancelamento da cotação. */
export function cancellationLine(cancel: DocumentCancellationDto, board?: FunnelBoardDto): string {
    const when = day(cancel.em)
    switch (cancel.origem) {
        case "conversao":
            return `Cancelada na conversão${cancel.cotacaoAceita ? ` com a ${cancel.cotacaoAceita}` : ""} em ${when}`
        case "volta_etapa":
            return cancel.etapa ? `Cancelada ao voltar o lead para ${labelOf(board, cancel.etapa)} em ${when}` : `Cancelada ao voltar o lead de etapa em ${when}`
        case "manual":
            return cancel.por ? `Cancelada por ${cancel.por} em ${when}` : `Cancelada manualmente em ${when}`
        default:
            return `Cancelada em ${when}`
    }
}

/** Dica do chip Cancelada: a causa (proposta: "Cancelada com a cotação COT-000002 · …"). */
export function cancellationHint(doc: ClientDocumentDto, board?: FunnelBoardDto): string | null {
    if (!doc.cancelamento) return null
    if (doc.tipo === "cotacao") return cancellationLine(doc.cancelamento, board)
    return `${inGender("Cancelada", doc.categoria.artigo)} com a cotação ${doc.cancelamento.cotacao} · ${cancellationLine(doc.cancelamento, board)}`
}

/** "R$ 97.000" (sem centavos quando inteiros) para a legenda de aprovados. */
export function approvedAmount(value: number): string {
    const whole = Number.isInteger(value)
    return value.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: whole ? 0 : 2 })
}

/** "2 cotações · 1 proposta". */
export function cancelledCaption(canceladas: { cotacoes: number; propostas: number }): string {
    const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
    return `${plural(canceladas.cotacoes, "cotação", "cotações")} · ${plural(canceladas.propostas, "proposta", "propostas")}`
}
