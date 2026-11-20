import type { InfiniteData } from "@tanstack/react-query"
import type { ConversationListFilters } from "../hooks/useConversations"
import type { AssignAction, AssignSkipReason, BulkAssignResultDto, ConversationDetailDto, ConversationListItemDto, ConversationListResponse } from "../types"
import { unreadBelongsTo } from "./unread"

/**
 * Atribuir/transferir (GO-DEV-710) no cache do TanStack Query: a resposta otimista troca o
 * responsável na hora (a conversa sai do Bolsão e das listas filtradas por outro responsável, com
 * a saída animada pela lista) e a reversão devolve o instantâneo anterior.
 */

export interface NewOwner {
    id: string
    nome: string | null
}

/**
 * A conversa, com o novo responsável, continua na lista com estes filtros? Em "Minhas", só se o
 * novo responsável for quem olha (`me`); sem saber quem olha, sai (a lista se refaz em seguida).
 * Em "Não lidas", idem: as não lidas passam ao novo responsável e deixam de ser pendência de quem olha.
 */
export function listKeepsOwner(filters: ConversationListFilters | undefined, ownerId: string, me?: string | null): boolean {
    if (!filters) return true
    if (filters.filtro === "bolsao") return false
    if (filters.minhas && ownerId !== me) return false
    if (filters.filtro === "nao_lidas" && ownerId !== me) return false
    if (filters.responsavel.length > 0 && !filters.responsavel.includes(ownerId)) return false
    return true
}

/** Item com o novo responsável; com `me`, recalcula de quem são as não lidas (sem saber, mantém). */
export function withOwner<T extends ConversationListItemDto | ConversationDetailDto>(item: T, owner: NewOwner, me?: string | null): T {
    const naoLidasDoResponsavel = me === undefined ? item.naoLidasDoResponsavel : !unreadBelongsTo(owner.id, me)
    return { ...item, responsavelId: owner.id, responsavelNome: owner.nome ?? item.responsavelNome, naoLidasDoResponsavel, bolsao: false, bolsaoMotivo: null }
}

/** Troca o responsável das conversas `ids` na lista em cache (ou as tira, se o filtro não as mantém). */
export function applyOwnerToList(data: InfiniteData<ConversationListResponse> | undefined, filters: ConversationListFilters | undefined, ids: ReadonlySet<string>, owner: NewOwner, me?: string | null) {
    if (!data) return data
    const keep = listKeepsOwner(filters, owner.id, me)
    return {
        ...data,
        pages: data.pages.map((page) => ({
            ...page,
            items: page.items.flatMap((item) => (ids.has(item.id) ? (keep ? [withOwner(item, owner, me)] : []) : [item])),
        })),
    }
}

/** Quantas das conversas `ids` estão no Bolsão nesta lista (o contador do chip diminui na hora). */
export function countBolsaoIn(data: InfiniteData<ConversationListResponse> | undefined, ids: ReadonlySet<string>): number {
    const seen = new Set<string>()
    for (const page of data?.pages ?? []) for (const item of page.items) if (ids.has(item.id) && item.bolsao) seen.add(item.id)
    return seen.size
}

export const ASSIGN_SKIP_LABELS: Record<AssignSkipReason, string> = {
    ja_responsavel: "já é o responsável",
    nao_elegivel: "vendedor não elegível",
    ja_mudou: "o responsável mudou",
    fora_do_escopo: "fora do seu escopo",
    erro: "erro inesperado",
}

const plural = (count: number, singular: string, pluralWord: string) => `${count} ${count === 1 ? singular : pluralWord}`

/** Resumo do lote: "8 transferidas, 2 atribuídas, 2 ignoradas" e o motivo de cada ignorada. */
export function bulkAssignSummary(result: BulkAssignResultDto, names: ReadonlyMap<string, string> = new Map(), maxLines = 5): { title: string; lines: string[] } {
    const count = (acao: AssignAction) => result.aplicadas.filter((item) => item.acao === acao).length
    const parts = [
        count("transferida") ? plural(count("transferida"), "transferida", "transferidas") : null,
        count("atribuida") ? plural(count("atribuida"), "atribuída", "atribuídas") : null,
        result.ignoradas.length ? plural(result.ignoradas.length, "ignorada", "ignoradas") : null,
    ].filter(Boolean)
    const lines = result.ignoradas.slice(0, maxLines).map((item) => `${names.get(item.id) ?? "Conversa"}: ${ASSIGN_SKIP_LABELS[item.motivo]}`)
    if (result.ignoradas.length > maxLines) lines.push(`e mais ${result.ignoradas.length - maxLines}`)
    return { title: parts.length ? parts.join(", ") : "Nenhuma conversa alterada", lines }
}

/** Divide a seleção em blocos (cada bloco é uma requisição curta). */
export function chunk<T>(items: readonly T[], size: number): T[][] {
    const out: T[][] = []
    for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size))
    return out
}

export function mergeBulkResults(results: readonly BulkAssignResultDto[]): BulkAssignResultDto {
    return { aplicadas: results.flatMap((result) => result.aplicadas), ignoradas: results.flatMap((result) => result.ignoradas) }
}
