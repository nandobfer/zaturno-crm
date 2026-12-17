/**
 * DTOs do Agente Assistente (ZC-20). O chat NUNCA recebe termo técnico: o passo de ferramenta chega só com o
 * rótulo humano e o estado (sem nome da ferramenta, entrada, resultado ou duração), e a mensagem sem modelo,
 * tokens nem o texto cru do erro — só um código que a tela traduz (`friendly.ts`).
 */

import type { AssistantFabColor } from "./constants"
import type { AssistantAvatarSettings } from "./avatar"
import type { HighlightAction } from "@/features/guides/types"

export type AssistantSessionStatus = "idle" | "running" | "awaiting_confirmation" | "error"

export interface AssistantSessionDto {
    id: string
    title: string
    summary: string
    titleSource: "auto" | "manual"
    status: AssistantSessionStatus
    archived: boolean
    messageCount: number
    lastMessageAt: string
    createdAt: string
    /** `guia`: sessão de um guia de primeiros passos (ZC-24), reaberta pela lista com a versão ativa. */
    tipo: "conversa" | "guia"
    guia: { id: string; rota: string } | null
}

export type AssistantConfirmationStatus = "pending" | "confirmed" | "cancelled" | "failed" | "expired"

export interface AssistantConfirmationDto {
    actionId: string
    summary: string
    status: AssistantConfirmationStatus
}

export type AssistantStepState = "running" | "done" | "error"

/** Passo de ferramenta como a pessoa vê: rótulo humano e estado. */
export interface AssistantStepPart {
    type: "step"
    id: string
    label: string
    state: AssistantStepState
    /** Código do erro (traduzido na tela); nunca o texto técnico. */
    errorCode: string | null
    confirmation: AssistantConfirmationDto | null
    /** Arquivo gerado pela ferramenta (relatório em PDF, ZC-30; planilha XLSX ou CSV, ZC-89): o cartão do chat baixa pela rota autenticada. */
    arquivo?: AssistantFileRef | null
}

/** Arquivo entregue na conversa: só o necessário para o cartão (nunca a chave do storage nem a URL assinada). */
export interface AssistantFileRef {
    id: string
    nome: string
    tamanho: number
    paginas: number | null
    /** Empresa em que o arquivo foi gerado (nula fora de um CRM). */
    empresa: string | null
}

export type AssistantPart = { type: "text"; text: string } | AssistantStepPart

export type AssistantMessageStatus = "complete" | "interrupted" | "error"

export interface AssistantMessageDto {
    id: string
    role: "user" | "assistant"
    kind: "message" | "confirmation"
    text: string
    /** Id opaco gerado no navegador (mensagem da pessoa): casa o balão otimista com o gravado. */
    clientMessageId: string | null
    parts: AssistantPart[]
    status: AssistantMessageStatus
    errorCode: string | null
    createdAt: string
}

export interface AssistantSessionDetailDto {
    session: AssistantSessionDto
    messages: AssistantMessageDto[]
}

/** Resposta em andamento (reconstruída no cliente pelas linhas do stream). */
export interface AssistantLiveMessage {
    id: string
    parts: AssistantPart[]
    startedAt: string
    thinking: boolean
}

/**
 * Linha do stream NDJSON do turno (`POST …/messages`, `POST /api/assistant/actions/[id]` e a reconexão
 * `GET …/stream`, que reenvia o estado acumulado a partir do `turn-start`).
 */
export type AssistantStreamLine =
    | { type: "session"; session: AssistantSessionDto }
    | { type: "user-message"; message: AssistantMessageDto }
    | { type: "turn-start"; messageId: string; startedAt: string }
    | { type: "thinking" }
    | { type: "text-delta"; text: string }
    | { type: "step-start"; id: string; label: string }
    | { type: "step-end"; id: string; state: "done" | "error"; errorCode: string | null; confirmation: AssistantConfirmationDto | null; arquivo?: AssistantFileRef | null }
    | { type: "turn-end"; messageId: string; status: AssistantMessageStatus; errorCode: string | null }
    | { type: "ping" }
    /** Ação na tela da pessoa pedida pelo agente (realce, ZC-24). Não é gravada: reabrir a conversa não refaz. */
    | { type: "client-action"; action: HighlightAction }

/** Situação do assistente para a pessoa logada (FAB e cabeçalho do chat). */
export interface AssistantStatusDto {
    /** Ligado e com provedor/modelo utilizáveis. */
    available: boolean
    /** Ligado na configuração (mesmo que o provedor falhe agora). */
    enabled: boolean
    displayName: string
    /** Fundo do FAB e do disco da marca no chat vazio. */
    fabColor: AssistantFabColor
    /** Identidade do avatar das respostas (marca, círculo e espaçamentos). */
    avatar: AssistantAvatarSettings
    /** Mostra o botão de configuração (`integrations.ai.edit`). */
    canConfigure: boolean
}
