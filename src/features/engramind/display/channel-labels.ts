import type { ChannelLabel } from "@engramind/client/react"
import {
    AGENT_NAME,
    ASSISTANT_GLOBAL_CHANNEL,
    GARIMPEIRO_AGENT_NAME,
    GARIMPEIRO_GLOBAL_CHANNEL,
    GLOBAL_CHANNEL,
    assistantCompanyChannel,
    assistantUserChannel,
    companyChannel,
    contactChannel,
    garimpeiroCompanyChannel,
} from "../constants"

/**
 * Rótulos legíveis dos canais de memória do CRM (ZC-36; módulo PURO: tela e servidor). Os slugs carregam ids
 * (`zaturno/empresas/<companyId>/contatos/<contactId>`, `zaturno/assistente/usuarios/<userId>`), e a regra do dono
 * é nunca mostrar id: todo canal exibido tem prefixo, título e dica montados aqui, com o nome vindo do banco e, sem
 * nome, um rótulo textual. A lib recebe o mapa no `channelLabels` do provider (com `hideChannelSlug`).
 */

export const UNNAMED_COMPANY = "Empresa sem nome"
export const UNNAMED_CONTACT = "Contato sem nome"
export const UNNAMED_PERSON = "Pessoa sem nome"

export interface NamedRef {
    id: string
    nome?: string | null
}

export interface ChannelLabelsInput {
    /** Nome exibido do Agente Assistente (configuração do uso de IA). */
    assistantName?: string
    /** Canal global do vendedor no mapa. */
    salesGlobal?: boolean
    /** Canais das empresas (vendedor). */
    companies?: readonly NamedRef[]
    /** Canais dos contatos (vendedor), com a empresa do contato. */
    contacts?: readonly (NamedRef & { companyId: string })[]
    /** Canal global do assistente no mapa. */
    assistantGlobal?: boolean
    /** Canais das empresas (assistente). */
    assistantCompanies?: readonly NamedRef[]
    /** Canais das pessoas (assistente). */
    assistantUsers?: readonly NamedRef[]
    /** Canal global do Agente Garimpeiro (ZC-50). */
    garimpeiroGlobal?: boolean
    /** Canais das empresas (Agente Garimpeiro). */
    garimpeiroCompanies?: readonly NamedRef[]
}

const nameOr = (value: string | null | undefined, fallback: string) => value?.trim() || fallback

export const companyDisplayName = (nome: string | null | undefined) => nameOr(nome, UNNAMED_COMPANY)
export const contactDisplayName = (nome: string | null | undefined) => nameOr(nome, UNNAMED_CONTACT)
export const personDisplayName = (nome: string | null | undefined) => nameOr(nome, UNNAMED_PERSON)

export function agentChannelLabels(input: ChannelLabelsInput): Map<string, ChannelLabel> {
    const labels = new Map<string, ChannelLabel>()
    const sales = AGENT_NAME
    const assistant = nameOr(input.assistantName, "Assistente")
    if (input.salesGlobal) labels.set(GLOBAL_CHANNEL, { prefix: `${sales} · `, title: "Global", hint: `Memórias globais do ${sales}: valem em todas as empresas` })
    for (const company of input.companies ?? []) {
        const name = companyDisplayName(company.nome)
        labels.set(companyChannel(company.id), { prefix: "Empresa · ", title: name, hint: `Memórias do ${sales} na empresa ${name}` })
    }
    for (const contact of input.contacts ?? []) {
        const name = contactDisplayName(contact.nome)
        labels.set(contactChannel(contact.companyId, contact.id), { prefix: "Contato · ", title: name, hint: `Memórias do ${sales} sobre o contato ${name}` })
    }
    if (input.assistantGlobal) labels.set(ASSISTANT_GLOBAL_CHANNEL, { prefix: `${assistant} · `, title: "Global", hint: `Memórias globais do ${assistant}: valem com todas as pessoas` })
    for (const company of input.assistantCompanies ?? []) {
        const name = companyDisplayName(company.nome)
        labels.set(assistantCompanyChannel(company.id), { prefix: `${assistant} · Empresa · `, title: name, hint: `Memórias do ${assistant} na empresa ${name}` })
    }
    for (const user of input.assistantUsers ?? []) {
        const name = personDisplayName(user.nome)
        labels.set(assistantUserChannel(user.id), { prefix: `${assistant} · Pessoa · `, title: name, hint: `O que o ${assistant} lembra sobre ${name}` })
    }
    if (input.garimpeiroGlobal) labels.set(GARIMPEIRO_GLOBAL_CHANNEL, { prefix: `${GARIMPEIRO_AGENT_NAME} · `, title: "Global", hint: `Memórias globais do ${GARIMPEIRO_AGENT_NAME}: valem em todas as empresas` })
    for (const company of input.garimpeiroCompanies ?? []) {
        const name = companyDisplayName(company.nome)
        labels.set(garimpeiroCompanyChannel(company.id), { prefix: `${GARIMPEIRO_AGENT_NAME} · Empresa · `, title: name, hint: `O que o ${GARIMPEIRO_AGENT_NAME} aprendeu sobre o mercado da empresa ${name}` })
    }
    return labels
}

/** Mapa serializável (resposta do proxy) → `Map` da lib. */
export const labelsFromRecord = (record: Record<string, ChannelLabel> | null | undefined): Map<string, ChannelLabel> => new Map(Object.entries(record ?? {}))
