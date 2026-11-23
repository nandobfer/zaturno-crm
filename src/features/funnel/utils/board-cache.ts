import type { LeadStage } from "../constants"
import type { FunnelDto, LeadCardDto } from "../types"
import { orderBetween, topOrder } from "./ordering"

/**
 * Atualizações PURAS do cache do quadro para a resposta otimista (mover e atribuir). Em falha,
 * o hook restaura o snapshot anterior e o `layout` do Framer Motion anima a reversão.
 * As colunas do kanban são as do quadro da empresa (ZC-29): `Object.keys(board.colunas)`.
 */

const isKanbanStage = (board: FunnelDto, stage: LeadStage): boolean => Object.hasOwn(board.colunas, stage)

function findCard(board: FunnelDto, leadId: string): LeadCardDto | undefined {
    for (const stage of Object.keys(board.colunas)) {
        const card = board.colunas[stage].cards.find((item) => item.id === leadId)
        if (card) return card
    }
    return board.desfechos.perdido.find((item) => item.id === leadId) ?? board.desfechos.opt_out.find((item) => item.id === leadId)
}

export function withoutCard(board: FunnelDto, leadId: string): FunnelDto {
    const colunas = Object.fromEntries(
        Object.keys(board.colunas).map((stage) => {
            const column = board.colunas[stage]
            const removed = column.cards.find((card) => card.id === leadId)
            if (!removed) return [stage, column]
            const cards = column.cards.filter((card) => card.id !== leadId)
            // O total vem do servidor e pode passar dos cards carregados (coluna no teto): ajusta por delta.
            return [stage, { cards, total: Math.max(0, column.total - 1), emCotacao: column.emCotacao - (removed.valorCotacao ?? 0) }]
        }),
    ) as FunnelDto["colunas"]
    return {
        colunas,
        desfechos: {
            perdido: board.desfechos.perdido.filter((card) => card.id !== leadId),
            opt_out: board.desfechos.opt_out.filter((card) => card.id !== leadId),
        },
    }
}

export interface MoveTarget {
    etapa: LeadStage
    antesDe?: string | null
    depoisDe?: string | null
    motivoPerda?: string | null
    /** Conversão: cotação aceita escolhida pelo vendedor (RN-009). */
    cotacaoAceitaId?: string | null
    /** Conversão: itens da cotação aceita que o cliente levou (cotação com mais de um item). */
    itensAceitos?: string[] | null
    /** Volta para uma coluna que cancela cotações, confirmada: cancela as abertas (RN-011). */
    cancelarCotacoes?: boolean
}

/** `valorCotacao`: valor que o card passa a mostrar (conversão: só a cotação aceita); omitido, mantém o atual. */
export function moveCardInBoard(board: FunnelDto, leadId: string, target: MoveTarget, valorCotacao?: number): FunnelDto {
    const card = findCard(board, leadId)
    if (!card) return board
    const next = withoutCard(board, leadId)
    const moved: LeadCardDto = {
        ...card,
        etapa: target.etapa,
        valorCotacao: valorCotacao ?? card.valorCotacao,
        motivoPerda: target.etapa === "perdido" ? (target.motivoPerda ?? null) : null,
        ultimaMovimentacaoEm: card.etapa === target.etapa ? card.ultimaMovimentacaoEm : new Date().toISOString(),
    }
    if (!isKanbanStage(next, target.etapa)) {
        const outcome = target.etapa === "opt_out" ? "opt_out" : "perdido"
        next.desfechos[outcome] = [moved, ...next.desfechos[outcome]]
        return next
    }
    const column = next.colunas[target.etapa]
    const cards = [...column.cards]
    const belowIndex = target.antesDe ? cards.findIndex((item) => item.id === target.antesDe) : -1
    const aboveIndex = target.depoisDe ? cards.findIndex((item) => item.id === target.depoisDe) : -1
    const insertAt = belowIndex >= 0 ? belowIndex : aboveIndex >= 0 ? aboveIndex + 1 : 0
    moved.ordem = orderBetween(cards[insertAt - 1]?.ordem, cards[insertAt]?.ordem) ?? (insertAt === 0 ? topOrder(cards[0]?.ordem) : moved.ordem)
    cards.splice(insertAt, 0, moved)
    next.colunas[target.etapa] = { cards, total: column.total + 1, emCotacao: column.emCotacao + (moved.valorCotacao ?? 0) }
    return next
}

export function assignInBoard(board: FunnelDto, leadIds: readonly string[], responsavelId: string | null, responsavelNome: string | null): FunnelDto {
    const ids = new Set(leadIds)
    const patch = (card: LeadCardDto) => (ids.has(card.id) ? { ...card, responsavelId, responsavelNome } : card)
    return {
        colunas: Object.fromEntries(Object.keys(board.colunas).map((stage) => [stage, { ...board.colunas[stage], cards: board.colunas[stage].cards.map(patch) }])) as FunnelDto["colunas"],
        desfechos: { perdido: board.desfechos.perdido.map(patch), opt_out: board.desfechos.opt_out.map(patch) },
    }
}

/** Card novo no TOPO da coluna (criação manual otimista); substitui um card de mesmo id. */
export function insertCardInBoard(board: FunnelDto, card: LeadCardDto): FunnelDto {
    const next = withoutCard(board, card.id)
    if (!isKanbanStage(next, card.etapa)) return next
    const column = next.colunas[card.etapa]
    const cards = [{ ...card, ordem: topOrder(column.cards[0]?.ordem) }, ...column.cards]
    next.colunas[card.etapa] = { cards, total: column.total + 1, emCotacao: column.emCotacao + (card.valorCotacao ?? 0) }
    return next
}

/** Substitui o card pela versão do servidor (sem mudar a posição local). */
export function replaceCard(board: FunnelDto, card: LeadCardDto): FunnelDto {
    const patch = (item: LeadCardDto) => (item.id === card.id ? { ...card } : item)
    return {
        colunas: Object.fromEntries(Object.keys(board.colunas).map((stage) => [stage, { ...board.colunas[stage], cards: board.colunas[stage].cards.map(patch) }])) as FunnelDto["colunas"],
        desfechos: { perdido: board.desfechos.perdido.map(patch), opt_out: board.desfechos.opt_out.map(patch) },
    }
}
