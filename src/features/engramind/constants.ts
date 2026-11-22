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
