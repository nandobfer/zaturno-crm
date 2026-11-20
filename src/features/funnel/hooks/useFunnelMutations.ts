"use client"

import { useMutation, useQueryClient, type QueryKey } from "@tanstack/react-query"
import { toast } from "sonner"
import { api, apiErrorCode, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { clientKeys, unwrapApi } from "@/features/clients/hooks/useClients"
import type { CreateLeadBody } from "../schemas"
import type { FunnelDto, LeadCardDto, QuoteDto } from "../types"
import { assignInBoard, insertCardInBoard, moveCardInBoard, replaceCard, withoutCard, type MoveTarget } from "../utils/board-cache"
import { funnelKeys } from "./useFunnel"

/**
 * Mutações do funil com RESPOSTA OTIMISTA (FR-021): o card muda na hora em todos os quadros em
 * cache; em falha o snapshot volta (o `layout` anima a reversão) e um toast explica o motivo.
 */

type Snapshot = Array<[readonly unknown[], FunnelDto | undefined]>

function useOptimisticBoard() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const boardsKey = [...funnelKeys.all(slug), "board"] as const
    return {
        slug,
        queryClient,
        async apply(update: (board: FunnelDto) => FunnelDto): Promise<Snapshot> {
            await queryClient.cancelQueries({ queryKey: boardsKey })
            const snapshot = queryClient.getQueriesData<FunnelDto>({ queryKey: boardsKey })
            for (const [key, board] of snapshot) if (board) queryClient.setQueryData(key, update(board))
            return snapshot
        },
        restore(snapshot: Snapshot | undefined) {
            for (const [key, board] of snapshot ?? []) queryClient.setQueryData(key, board)
        },
        /** `refresh`: o que refazer depois (padrão: só os quadros). */
        settle(card?: LeadCardDto, refresh: QueryKey = boardsKey) {
            if (card) for (const [key, board] of queryClient.getQueriesData<FunnelDto>({ queryKey: boardsKey })) if (board) queryClient.setQueryData(key, replaceCard(board, card))
            void queryClient.invalidateQueries({ queryKey: refresh })
        },
    }
}

/** Respostas do servidor que pedem confirmação das cotações (tratadas por `useQuoteMoveGuard`). */
export const QUOTE_GUARD_CODES = new Set(["QUOTE_CHOICE_REQUIRED", "QUOTE_ITEMS_CHOICE_REQUIRED", "OPEN_QUOTES_WILL_BE_CANCELLED"])

export interface MoveLeadVariables extends MoveTarget {
    leadId: string
    caminho: "arrastar" | "card"
    /** Movimento manual fora da categorização automática (`justificationRequired`). */
    justificativa?: string | null
}

/**
 * Valor do card convertido (#122): a cotação aceita, só com os itens que o cliente levou. Vem das
 * cotações em cache (o diálogo da conversão acabou de carregá-las); sem elas, o card mantém o valor.
 */
export function convertedValue(quotes: QuoteDto[] | undefined, target: MoveTarget): number | undefined {
    const quote = target.etapa === "convertido" ? quotes?.find((item) => item.id === target.cotacaoAceitaId) : undefined
    if (!quote) return undefined
    if (!target.itensAceitos) return quote.total
    const aceitos = new Set(target.itensAceitos)
    return Math.round(quote.itens.reduce((sum, item) => sum + (aceitos.has(item.id) ? item.subtotal : 0), 0) * 100) / 100
}

export function useMoveLead() {
    const board = useOptimisticBoard()
    return useMutation({
        mutationFn: async ({ leadId, ...body }: MoveLeadVariables) =>
            unwrapApi((await api.patch<ApiResponse<LeadCardDto>>(`/${board.slug}/leads/${leadId}/move`, body)).data),
        onMutate: async (variables) => {
            const valor = convertedValue(board.queryClient.getQueryData<QuoteDto[]>(funnelKeys.quotes(board.slug, variables.leadId)), variables)
            return { snapshot: await board.apply((current) => moveCardInBoard(current, variables.leadId, variables, valor)) }
        },
        onError: (error, _variables, context) => {
            board.restore(context?.snapshot)
            // Confirmações das cotações (escolher a aceita, cancelar ao voltar) abrem um diálogo em vez do aviso.
            if (!QUOTE_GUARD_CODES.has(apiErrorCode(error) ?? "")) toast.error(apiErrorMessage(error, "Não foi possível mover o card"))
        },
        // Mover muda as cotações, as propostas e o histórico do lead (converter, voltar, perder) e a
        // etapa na ficha do cliente: tudo isso é refeito, não só o quadro.
        onSuccess: (card) => {
            board.settle(card, funnelKeys.all(board.slug))
            void board.queryClient.invalidateQueries({ queryKey: clientKeys.all(board.slug) })
        },
    })
}

export function useAssignLeads() {
    const board = useOptimisticBoard()
    return useMutation({
        mutationFn: async ({ leadIds, responsavelId }: { leadIds: string[]; responsavelId: string | null; responsavelNome: string | null }) => {
            if (leadIds.length === 1) {
                await api.patch(`/${board.slug}/leads/${leadIds[0]}/assign`, { responsavelId })
                return { atribuidos: 1 }
            }
            return unwrapApi((await api.post<ApiResponse<{ atribuidos: number }>>(`/${board.slug}/leads/assign-bulk`, { leadIds, responsavelId })).data)
        },
        onMutate: async ({ leadIds, responsavelId, responsavelNome }) => ({
            snapshot: await board.apply((current) => assignInBoard(current, leadIds, responsavelId, responsavelNome)),
        }),
        onError: (error, _variables, context) => {
            board.restore(context?.snapshot)
            toast.error(apiErrorMessage(error, "Não foi possível atribuir o responsável"))
        },
        onSuccess: (result, variables) => {
            if (variables.leadIds.length > 1) toast.success(`${result.atribuidos} leads atribuídos`)
            board.settle()
        },
    })
}

/** `POST /{slug}/leads`: o mesmo pedido do "+" do quadro e do "Criar lead" da Minha carteira. */
export async function postLead(slug: string, body: CreateLeadBody): Promise<LeadCardDto> {
    return unwrapApi((await api.post<ApiResponse<LeadCardDto>>(`/${slug}/leads`, body)).data)
}

export interface CreateLeadVariables {
    body: CreateLeadBody
    /** Card provisório exibido até a resposta do servidor. */
    preview: LeadCardDto
}

/** Criação manual (botão "+"): o card aparece no topo da coluna na hora; em falha, some com animação. */
export function useCreateLead() {
    const board = useOptimisticBoard()
    return useMutation({
        mutationFn: async ({ body }: CreateLeadVariables) => postLead(board.slug, body),
        onMutate: async ({ preview }) => ({ snapshot: await board.apply((current) => insertCardInBoard(current, preview)) }),
        onError: (error, _variables, context) => {
            board.restore(context?.snapshot)
            toast.error(apiErrorMessage(error, "Não foi possível criar o lead"))
        },
        onSuccess: (card, { preview }) => {
            for (const [key, current] of board.queryClient.getQueriesData<FunnelDto>({ queryKey: [...funnelKeys.all(board.slug), "board"] })) {
                if (current) board.queryClient.setQueryData(key, insertCardInBoard(withoutCard(current, preview.id), card))
            }
            toast.success(`Lead criado: ${card.razaoSocial}`)
            board.settle()
        },
    })
}

export function useSetInterest() {
    const board = useOptimisticBoard()
    return useMutation({
        mutationFn: async ({ leadId, interesse }: { leadId: string; interesse: number }) =>
            unwrapApi((await api.patch<ApiResponse<LeadCardDto>>(`/${board.slug}/leads/${leadId}/interest`, { interesse })).data),
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível alterar o interesse")),
        onSuccess: (card) => board.settle(card),
    })
}

export function useRoundRobin() {
    const board = useOptimisticBoard()
    const preview = useMutation({
        mutationFn: async () => unwrapApi((await api.post<ApiResponse<{ total: number }>>(`/${board.slug}/leads/round-robin/preview`)).data),
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível calcular o rodízio")),
    })
    const run = useMutation({
        mutationFn: async (vendedores: string[]) =>
            unwrapApi((await api.post<ApiResponse<{ atribuidos: number }>>(`/${board.slug}/leads/round-robin`, { vendedores })).data),
        onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível aplicar o rodízio")),
        onSuccess: (result) => {
            toast.success(`${result.atribuidos} leads atribuídos pelo rodízio`)
            board.settle()
        },
    })
    return { preview, run }
}
