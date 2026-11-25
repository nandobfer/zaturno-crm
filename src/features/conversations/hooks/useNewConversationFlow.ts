"use client"

import { useCallback, useMemo, useReducer } from "react"
import type { ClientListItemDto } from "@/features/clients/types"
import type { WhatsAppTemplateDto } from "@/features/settings/types"
import type { StartContactDto } from "../types"
import type { ConversationSource, ConversationTemplateDraft } from "../utils/conversation-template-mapping"

/**
 * Estado da Nova conversa: etapa, cliente, contato e o mapa do template. Voltar
 * nunca descarta nada; trocar o cliente limpa contato e template; trocar o contato mantém o
 * template e as origens (o arquivo do cabeçalho foi enviado pela conversa do contato anterior e
 * sai). Trocar o número de WhatsApp (ZC-37) limpa o contato (o estado dele é por número) e o template (cada WABA
 * tem os seus). Só fechar ou concluir zera tudo (o modal é desmontado).
 */

export type NewConversationStep = "cliente" | "contato" | "template"
export const NEW_CONVERSATION_STEPS: readonly NewConversationStep[] = ["cliente", "contato", "template"]

export interface FlowClient {
    id: string
    nome: string
    razaoSocial: string
    /** `null` = cliente sem CNPJ/CPF. */
    documento: string | null
    cidade: string
    uf: string
    optOut: boolean
}

/** Cliente da lista, da ficha ou recém-cadastrado → cliente do fluxo. */
export function toFlowClient(client: Pick<ClientListItemDto, "id" | "razaoSocial" | "nomeFantasia" | "documento" | "cidade" | "uf" | "optOut">): FlowClient {
    return { id: client.id, nome: client.nomeFantasia || client.razaoSocial, razaoSocial: client.razaoSocial, documento: client.documento, cidade: client.cidade, uf: client.uf, optOut: Boolean(client.optOut) }
}

export type FlowContact = Pick<StartContactDto, "id" | "nome">

export interface NewConversationState {
    step: NewConversationStep
    client: FlowClient | null
    contact: FlowContact | null
    /** Número de WhatsApp da nova conversa (ZC-37). */
    numberId: string | null
    /** Template escolhido e o mapa dele (origens e arquivo do cabeçalho). */
    draft: ConversationTemplateDraft | null
}

export type NewConversationAction =
    | { type: "client"; client: FlowClient }
    | { type: "contact"; contact: FlowContact }
    | { type: "number"; numberId: string }
    | { type: "template"; template: Pick<WhatsAppTemplateDto, "templateId" | "name" | "language"> | null }
    | { type: "variable"; key: string; source: ConversationSource }
    | { type: "media"; media: ConversationTemplateDraft["midiaCabecalho"] }
    | { type: "step"; step: NewConversationStep }
    | { type: "back" }

export function initialFlowState(client?: FlowClient | null, contact?: FlowContact | null): NewConversationState {
    return { step: client ? "contato" : "cliente", client: client ?? null, contact: client ? (contact ?? null) : null, numberId: null, draft: null }
}

/** Maior etapa navegável no stepper: Contato só com cliente fora de opt-out; Template só com contato e número. */
export function maxReachableStep(state: Pick<NewConversationState, "client" | "contact"> & Partial<Pick<NewConversationState, "numberId">>): number {
    if (!state.client || state.client.optOut) return 0
    return state.contact && state.numberId !== null ? 2 : 1
}

export function newConversationReducer(state: NewConversationState, action: NewConversationAction): NewConversationState {
    switch (action.type) {
        case "client":
            if (state.client?.id === action.client.id) return { ...state, client: action.client }
            return { ...state, client: action.client, contact: null, draft: null }
        case "contact":
            if (state.contact?.id === action.contact.id) return { ...state, contact: action.contact }
            return { ...state, contact: action.contact, draft: state.draft ? { ...state.draft, midiaCabecalho: null } : null }
        case "number": {
            if (state.numberId === action.numberId) return state
            // Primeira escolha (automática ou do contato inicial da ficha): só grava. Troca: contato e template recomeçam.
            if (state.numberId === null) return { ...state, numberId: action.numberId }
            return { ...state, numberId: action.numberId, contact: null, draft: null, step: state.step === "template" ? "contato" : state.step }
        }
        case "template": {
            const template = action.template
            if (!template) return { ...state, draft: null }
            if (state.draft?.templateId === template.templateId) return state
            return { ...state, draft: { templateId: template.templateId, templateName: template.name, language: template.language, variaveis: {}, midiaCabecalho: null } }
        }
        case "variable":
            return state.draft ? { ...state, draft: { ...state.draft, variaveis: { ...state.draft.variaveis, [action.key]: action.source } } } : state
        case "media":
            return state.draft ? { ...state, draft: { ...state.draft, midiaCabecalho: action.media } } : state
        case "step":
            return NEW_CONVERSATION_STEPS.indexOf(action.step) <= maxReachableStep(state) ? { ...state, step: action.step } : state
        case "back": {
            const index = NEW_CONVERSATION_STEPS.indexOf(state.step)
            return index > 0 ? { ...state, step: NEW_CONVERSATION_STEPS[index - 1]! } : state
        }
    }
}

export function useNewConversationFlow(initialClient?: FlowClient | null, initialContact?: FlowContact | null) {
    const [state, dispatch] = useReducer(newConversationReducer, undefined, () => initialFlowState(initialClient, initialContact))
    // Escolher já avança (sem botão "Avançar"); cliente em opt-out fica escolhido, com o aviso, e não avança.
    const selectClient = useCallback((client: FlowClient) => {
        dispatch({ type: "client", client })
        if (!client.optOut) dispatch({ type: "step", step: "contato" })
    }, [])
    const selectContact = useCallback((contact: FlowContact) => {
        dispatch({ type: "contact", contact })
        dispatch({ type: "step", step: "template" })
    }, [])
    const selectNumber = useCallback((numberId: string) => dispatch({ type: "number", numberId }), [])
    const selectTemplate = useCallback((template: Pick<WhatsAppTemplateDto, "templateId" | "name" | "language"> | null) => dispatch({ type: "template", template }), [])
    const setVariable = useCallback((key: string, source: ConversationSource) => dispatch({ type: "variable", key, source }), [])
    const setMedia = useCallback((media: ConversationTemplateDraft["midiaCabecalho"]) => dispatch({ type: "media", media }), [])
    const goTo = useCallback((step: NewConversationStep) => dispatch({ type: "step", step }), [])
    const back = useCallback(() => dispatch({ type: "back" }), [])
    return useMemo(
        () => ({ state, maxReachable: maxReachableStep(state), selectClient, selectContact, selectNumber, selectTemplate, setVariable, setMedia, goTo, back }),
        [state, selectClient, selectContact, selectNumber, selectTemplate, setVariable, setMedia, goTo, back],
    )
}
