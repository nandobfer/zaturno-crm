import { SALES_AGENT_NAME } from "@/features/sales-agent/constants"

/**
 * Rede de memórias do Agente Vendedor no Engramind (ZC-2; módulo PURO: tela e servidor). O CRM é um app
 * consumidor (`@engramind/client`, modo `app`): o agente, os canais, as assinaturas e o token do agente
 * nascem na configuração automática pelo token de app; a gestão da rede fica no Opex.
 *
 * Canais (slug hierárquico; `companyId`/`contactId` = ObjectId em hex minúsculo):
 * - global: `zaturno/vendedor/global` (todas as empresas);
 * - empresa: `zaturno/empresas/<companyId>`;
 * - contato: `zaturno/empresas/<companyId>/contatos/<contactId>` — sempre aninhado sob a empresa.
 *
 * Um agente único (`zaturno/agente-vendedor`) assina o global (exata) e `zaturno/empresas/*` (prefixo).
 * O isolamento entre empresas é do servidor do CRM: os canais são montados só a partir do `companyId`
 * resolvido no servidor, toda leitura informa os canais explicitamente (`assertChannelSelection`) e a
 * edição pelo id confere o canal da memória antes de gravar.
 */

export const ENGRAMIND_APP = "zaturno"
export const ENGRAMIND_INTEGRATION_ID = "engramind"
export const ENGRAMIND_USER_AGENT = "zaturno-crm"

/** Agente do Agente Vendedor (`zaturno/agente-vendedor`). */
export const AGENT_IDENTITY = "agente-vendedor"
export const AGENT_SLUG = `${ENGRAMIND_APP}/${AGENT_IDENTITY}`
export const AGENT_NAME = SALES_AGENT_NAME
export const AGENT_DESCRIPTION = "Atendimento por IA do Zaturno CRM: lê as memórias globais, da empresa e do contato e grava as do contato."
/** Escopos do token do agente (reemitido quando diverge). */
export const AGENT_TOKEN_SCOPES = ["read", "write", "delete"] as const

export const GLOBAL_CHANNEL = "zaturno/vendedor/global"
export const COMPANY_CHANNEL_PREFIX = "zaturno/empresas/"
/** Assinatura por prefixo do agente: alcança os canais das empresas e dos contatos. */
export const COMPANIES_SUBSCRIPTION_TARGET = `${COMPANY_CHANNEL_PREFIX}*`

const OBJECT_ID = /^[a-f0-9]{24}$/

function assertObjectId(value: string, label: string): string {
    const id = value.trim().toLowerCase()
    if (!OBJECT_ID.test(id)) throw new Error(`${label} inválido para o canal de memórias`)
    return id
}

export function companyChannel(companyId: string): string {
    return `${COMPANY_CHANNEL_PREFIX}${assertObjectId(companyId, "companyId")}`
}

export function contactChannel(companyId: string, contactId: string): string {
    return `${companyChannel(companyId)}/contatos/${assertObjectId(contactId, "contactId")}`
}

export type MemoryChannelRef = { kind: "global" } | { kind: "empresa"; companyId: string } | { kind: "contato"; companyId: string; contactId: string }

/** Slug → global, empresa ou contato (outro slug → `null`). */
export function parseMemoryChannel(slug: string | null | undefined): MemoryChannelRef | null {
    if (!slug) return null
    if (slug === GLOBAL_CHANNEL) return { kind: "global" }
    if (!slug.startsWith(COMPANY_CHANNEL_PREFIX)) return null
    const parts = slug.slice(COMPANY_CHANNEL_PREFIX.length).split("/")
    const [companyId, segment, contactId, ...rest] = parts
    if (!companyId || !OBJECT_ID.test(companyId) || rest.length) return null
    if (parts.length === 1) return { kind: "empresa", companyId }
    if (segment === "contatos" && contactId && OBJECT_ID.test(contactId)) return { kind: "contato", companyId, contactId }
    return null
}

/**
 * Seleção de canais de uma leitura (contexto, lista, busca) da empresa `companyId`: nunca vazia (com o
 * prefixo `zaturno/empresas/*`, uma leitura sem seleção alcançaria todas as empresas) e só com o global,
 * o canal da empresa ou os dos contatos dela. `companyId = null` aceita só o global.
 */
export function assertChannelSelection(channels: readonly string[], companyId: string | null): string[] {
    if (channels.length === 0) throw new Error("Seleção de canais vazia: informe os canais da leitura")
    for (const channel of channels) {
        const ref = parseMemoryChannel(channel)
        if (!ref) throw new Error(`Canal fora da rede do Agente Atendente: ${channel}`)
        if (ref.kind !== "global" && ref.companyId !== companyId) throw new Error("Canal de outra empresa na seleção")
    }
    return [...channels]
}

/** Canais lidos no turno: as instruções permanentes (global + empresa) e as memórias do contato. */
export function turnChannels(companyId: string, contactId: string): { permanentes: string[]; contato: string[] } {
    return { permanentes: [GLOBAL_CHANNEL, companyChannel(companyId)], contato: [contactChannel(companyId, contactId)] }
}

export const GLOBAL_CHANNEL_NAME = `${AGENT_NAME} · global`
export const GLOBAL_CHANNEL_DESCRIPTION = `Instruções que o ${AGENT_NAME} segue em todas as empresas do Zaturno CRM.`
export const companyChannelName = (companyName: string) => `${AGENT_NAME} · ${companyName}`.slice(0, 120)
export const contactChannelName = (contactName: string) => `Contato · ${contactName || "sem nome"}`.slice(0, 120)

/** Origem gravada em cada memória (`origin`/`last_origin`): quem escreveu por último. */
export const ORIGIN_AGENT = { source: "agente-vendedor", label: AGENT_NAME } as const
export const ORIGIN_USER_SOURCE = "usuario"

/** Evento Pusher no canal da integração (`private-integration-engramind`): `{ type }`, sem textos. */
export const ENGRAMIND_UPDATED_EVENT = "engramind-updated"

/** Espera máxima de um turno pelo provisionamento sob demanda do token do agente. */
export const LAZY_WAIT_MS = 3_000

/** Memórias ativas por contato: ao criar além disso, a menos recente é arquivada (também na entrega da fila). */
export const CONTACT_MEMORY_LIMIT = 20

/** Prefixo dos ids devolvidos para criações que ficaram na fila (sem id no Engramind ainda). */
export const PENDING_ID_PREFIX = "pendente:"

// ── Agente Assistente (ZC-20) ────────────────────────────────────────────────
//
// Rede própria, fora de `zaturno/empresas/*` (o Agente Vendedor não alcança nada do assistente, e vice-versa):
// - global: `zaturno/assistente/global`;
// - empresa: `zaturno/assistente/empresas/<companyId>`;
// - usuário: `zaturno/assistente/usuarios/<userId>` (independente de empresa).
// O agente `zaturno/agente-assistente` assina o global (exata) e os dois prefixos. O slug nunca muda; o nome de
// exibição acompanha a configuração do uso de IA `assistant`.

export type EngramindAgentKind = "vendedor" | "assistente" | "garimpeiro"

export const ASSISTANT_AGENT_IDENTITY = "agente-assistente"
export const ASSISTANT_AGENT_SLUG = `${ENGRAMIND_APP}/${ASSISTANT_AGENT_IDENTITY}`
export const ASSISTANT_AGENT_DESCRIPTION = "Assistente do Zaturno CRM: conversa com as pessoas dentro do CRM e lê as memórias globais, da empresa aberta e da própria pessoa."

export const ASSISTANT_GLOBAL_CHANNEL = "zaturno/assistente/global"
export const ASSISTANT_COMPANY_CHANNEL_PREFIX = "zaturno/assistente/empresas/"
export const ASSISTANT_USER_CHANNEL_PREFIX = "zaturno/assistente/usuarios/"
export const ASSISTANT_COMPANIES_SUBSCRIPTION_TARGET = `${ASSISTANT_COMPANY_CHANNEL_PREFIX}*`
export const ASSISTANT_USERS_SUBSCRIPTION_TARGET = `${ASSISTANT_USER_CHANNEL_PREFIX}*`

export const assistantCompanyChannel = (companyId: string) => `${ASSISTANT_COMPANY_CHANNEL_PREFIX}${assertObjectId(companyId, "companyId")}`
export const assistantUserChannel = (userId: string) => `${ASSISTANT_USER_CHANNEL_PREFIX}${assertObjectId(userId, "userId")}`

export type AssistantChannelRef = { kind: "global" } | { kind: "empresa"; companyId: string } | { kind: "usuario"; userId: string }

/** Slug → global, empresa ou usuário do assistente (outro slug → `null`). */
export function parseAssistantChannel(slug: string | null | undefined): AssistantChannelRef | null {
    if (!slug) return null
    if (slug === ASSISTANT_GLOBAL_CHANNEL) return { kind: "global" }
    for (const [prefix, kind] of [
        [ASSISTANT_COMPANY_CHANNEL_PREFIX, "empresa"],
        [ASSISTANT_USER_CHANNEL_PREFIX, "usuario"],
    ] as const) {
        if (!slug.startsWith(prefix)) continue
        const id = slug.slice(prefix.length)
        if (!OBJECT_ID.test(id)) return null
        return kind === "empresa" ? { kind, companyId: id } : { kind, userId: id }
    }
    return null
}

// ── Agente Garimpeiro (ZC-50) ────────────────────────────────────────────────────────────────
//
// Rede própria, fora de `zaturno/empresas/*` e de `zaturno/assistente/*` (nenhum outro agente alcança o Garimpeiro):
// - global: `zaturno/garimpeiro/global` (aprendizados que valem para todas as empresas);
// - empresa: `zaturno/garimpeiro/empresas/<companyId>` (mercado da empresa, fontes, descartes).
// O agente `zaturno/agente-garimpeiro` assina o global (exata) e o prefixo das empresas. O slug nunca muda.

export const GARIMPEIRO_AGENT_IDENTITY = "agente-garimpeiro"
export const GARIMPEIRO_AGENT_SLUG = `${ENGRAMIND_APP}/${GARIMPEIRO_AGENT_IDENTITY}`
export const GARIMPEIRO_AGENT_NAME = "Agente Garimpeiro"
export const GARIMPEIRO_AGENT_DESCRIPTION = "Prospecção do Zaturno CRM: busca empresas na web para cada empresa cliente e grava os aprendizados da busca."

export const GARIMPEIRO_GLOBAL_CHANNEL = "zaturno/garimpeiro/global"
export const GARIMPEIRO_COMPANY_CHANNEL_PREFIX = "zaturno/garimpeiro/empresas/"
export const GARIMPEIRO_COMPANIES_SUBSCRIPTION_TARGET = `${GARIMPEIRO_COMPANY_CHANNEL_PREFIX}*`

export const garimpeiroCompanyChannel = (companyId: string) => `${GARIMPEIRO_COMPANY_CHANNEL_PREFIX}${assertObjectId(companyId, "companyId")}`

export type GarimpeiroChannelRef = { kind: "global" } | { kind: "empresa"; companyId: string }

/** Slug → global ou empresa do Garimpeiro (outro slug → `null`). */
export function parseGarimpeiroChannel(slug: string | null | undefined): GarimpeiroChannelRef | null {
    if (!slug) return null
    if (slug === GARIMPEIRO_GLOBAL_CHANNEL) return { kind: "global" }
    if (!slug.startsWith(GARIMPEIRO_COMPANY_CHANNEL_PREFIX)) return null
    const id = slug.slice(GARIMPEIRO_COMPANY_CHANNEL_PREFIX.length)
    return OBJECT_ID.test(id) ? { kind: "empresa", companyId: id } : null
}

/** Seleção de canais de uma leitura do Garimpeiro: nunca vazia e só com o global e o canal da empresa do escopo. */
export function assertGarimpeiroChannelSelection(channels: readonly string[], companyId: string | null): string[] {
    if (channels.length === 0) throw new Error("Seleção de canais vazia: informe os canais da leitura")
    for (const channel of channels) {
        const ref = parseGarimpeiroChannel(channel)
        if (!ref) throw new Error(`Canal fora da rede do Agente Garimpeiro: ${channel}`)
        if (ref.kind === "empresa" && ref.companyId !== companyId) throw new Error("Canal de outra empresa na seleção")
    }
    return [...channels]
}

export const garimpeiroTurnChannels = (companyId: string): string[] => [GARIMPEIRO_GLOBAL_CHANNEL, garimpeiroCompanyChannel(companyId)]
export const GARIMPEIRO_GLOBAL_CHANNEL_NAME = `${GARIMPEIRO_AGENT_NAME} · global`
export const GARIMPEIRO_GLOBAL_CHANNEL_DESCRIPTION = "Aprendizados de prospecção que o Agente Garimpeiro usa em todas as empresas do Zaturno CRM."
export const garimpeiroCompanyChannelName = (companyName: string) => `${GARIMPEIRO_AGENT_NAME} · ${companyName}`.slice(0, 120)
export const ORIGIN_GARIMPEIRO = { source: "agente-garimpeiro", label: GARIMPEIRO_AGENT_NAME } as const

/** Agente dono do canal (`null` = fora das redes do CRM). */
export function agentOfChannel(slug: string): EngramindAgentKind | null {
    if (parseMemoryChannel(slug)) return "vendedor"
    if (parseAssistantChannel(slug)) return "assistente"
    if (parseGarimpeiroChannel(slug)) return "garimpeiro"
    return null
}

export interface AssistantChannelScope {
    /** Empresa aberta no turno (`null` = fora de um CRM). */
    companyId: string | null
    /** Pessoa que conversa (`null` = só global/empresa, ex.: tela do administrador). */
    userId: string | null
}

/**
 * Seleção de canais de uma leitura do assistente: nunca vazia (com os prefixos, uma leitura sem seleção alcançaria
 * todas as empresas e pessoas) e só com o global, o canal da empresa do escopo e o da própria pessoa.
 */
export function assertAssistantChannelSelection(channels: readonly string[], scope: AssistantChannelScope): string[] {
    if (channels.length === 0) throw new Error("Seleção de canais vazia: informe os canais da leitura")
    for (const channel of channels) {
        const ref = parseAssistantChannel(channel)
        if (!ref) throw new Error(`Canal fora da rede do Agente Assistente: ${channel}`)
        if (ref.kind === "empresa" && ref.companyId !== scope.companyId) throw new Error("Canal de outra empresa na seleção")
        if (ref.kind === "usuario" && ref.userId !== scope.userId) throw new Error("Canal de outra pessoa na seleção")
    }
    return [...channels]
}

/** Canais lidos no turno do assistente: global + pessoa + empresa aberta (quando houver). */
export function assistantTurnChannels(userId: string, companyId: string | null): string[] {
    return [ASSISTANT_GLOBAL_CHANNEL, assistantUserChannel(userId), ...(companyId ? [assistantCompanyChannel(companyId)] : [])]
}

export const ASSISTANT_GLOBAL_CHANNEL_DESCRIPTION = "Instruções que o assistente segue com todas as pessoas, em todas as empresas do Zaturno CRM."
export const assistantGlobalChannelName = (displayName: string) => `${displayName} · global`.slice(0, 120)
export const assistantCompanyChannelName = (displayName: string, companyName: string) => `${displayName} · ${companyName}`.slice(0, 120)
export const assistantUserChannelName = (displayName: string, userName: string) => `${displayName} · ${userName || "pessoa"}`.slice(0, 120)

/** Origem gravada nas memórias escritas pelo próprio assistente. */
export const ORIGIN_ASSISTANT_SOURCE = "agente-assistente"

/** Memórias ativas por pessoa (o assistente arquiva a mais antiga ao passar disso). */
export const ASSISTANT_USER_MEMORY_LIMIT = 20

import type { ScreenTab } from "@/features/layout/tabs/screen-tabs"

/** Abas da integração Engramind, cada uma no caminho (`/administracao/integracoes/engramind/rede`, ZC-27). */
export const ENGRAMIND_TABS = [
    { id: "geral", label: "Geral" },
    { id: "rede", label: "Rede de memórias" },
    // ZC-71: a rede de memórias do app inteiro (todos os agentes), só leitura.
    { id: "memorias", label: "Memórias" },
] as const satisfies readonly ScreenTab[]
export type EngramindTab = (typeof ENGRAMIND_TABS)[number]["id"]
