import { Types } from "mongoose"
import type { ChannelLabel } from "@engramind/client/react"
import { createEngramindProxy, matchProxyRoute, proxySegments, type EngramindClient } from "@engramind/client/server"
import { dbConnect } from "@/lib/db"
import { Company } from "@/lib/db/models/Company"
import { Contact } from "@/lib/db/models/Contact"
import type { AuthContext } from "@/lib/auth/context"
import { userDisplayNames } from "@/features/users/services/user-display-names"
import {
    ASSISTANT_GLOBAL_CHANNEL,
    GARIMPEIRO_GLOBAL_CHANNEL,
    GLOBAL_CHANNEL,
    assistantCompanyChannel,
    assistantUserChannel,
    companyChannel,
    contactChannel,
    garimpeiroCompanyChannel,
} from "../constants"
import { agentChannelLabels } from "../display/channel-labels"
import { APP_UNIVERSE_PROXY_PATH, appUniverseAccessOf, MEMORIES_FORBIDDEN_MESSAGE, MEMORIES_READ_ONLY_MESSAGE } from "../display/app-universe"
import { engramindAppClient } from "./client"
import { engramindLog } from "./shared"

/**
 * Aba "Memórias" da integração Engramind (ZC-71, SOMENTE servidor): a rede de memórias do app inteiro (todos os
 * agentes e canais que o token de app alcança), pelo proxy da lib `@engramind/client` no modo app, SÓ LEITURA, no
 * padrão do `handleProxy` do dndicas. O token de app nunca sai do servidor.
 *
 * Acesso: ver a integração Engramind (a central confere) + `integrations.ai.view` + acesso a todas as empresas — as
 * mesmas condições da leitura das memórias globais dos agentes. Sem elas, 403 com o motivo (a tela mostra o estado,
 * nunca uma lista parcial). Operação de escrita ou fora da lista de leitura: 403 `ENGRAMIND_READ_ONLY`, sem chamar o
 * Engramind.
 */

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } })

/** A pessoa pode ler a rede do app? (regra única da rota e da tela). */
export function canReadAppUniverse(auth: Pick<AuthContext, "can" | "companyAccess">): boolean {
    return auth.companyAccess === "all" && auth.can("integrations.engramind.view") && auth.can("integrations.ai.view")
}

/** Proxy só leitura da rede do app. `client` injetável nos testes. */
export async function handleAppUniverseProxy(request: Request, auth: Pick<AuthContext, "can" | "companyAccess">, options: { client?: () => Promise<EngramindClient | null> } = {}): Promise<Response> {
    if (!canReadAppUniverse(auth)) return json(403, { success: false, error: MEMORIES_FORBIDDEN_MESSAGE, code: "ENGRAMIND_MEMORIES_FORBIDDEN" })
    const segments = proxySegments(new URL(request.url).pathname, APP_UNIVERSE_PROXY_PATH)
    const operation = segments ? (matchProxyRoute(request.method, segments, "app")?.route.operation ?? null) : null
    if (appUniverseAccessOf(operation) !== "view") return json(403, { success: false, error: MEMORIES_READ_ONLY_MESSAGE, code: "ENGRAMIND_READ_ONLY" })
    const client = options.client ?? engramindAppClient
    const proxy = createEngramindProxy({
        client,
        mode: "app",
        basePath: APP_UNIVERSE_PROXY_PATH,
        onError: (error, route) => engramindLog.warn({ operation: route?.operation ?? null, err: error instanceof Error ? error.message : String(error) }, "[engramind] proxy da rede do app falhou"),
    })
    return proxy(request)
}

// ── Rótulos legíveis ────────────────────────────────────────────────────────

/** Padrão de um canal montado pela função do CRM: os ids (marcadores) viram grupos `([a-f0-9]{24})`. */
function slugPattern(build: (...ids: string[]) => string, arity: number): RegExp {
    const markers = Array.from({ length: arity }, (_, index) => String.fromCharCode(97 + index).repeat(24))
    let source = build(...markers).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    for (const marker of markers) source = source.replace(marker, "([a-f0-9]{24})")
    return new RegExp(`^${source}$`)
}

const COMPANY = slugPattern(companyChannel, 1)
const CONTACT = slugPattern(contactChannel, 2)
const ASSISTANT_COMPANY = slugPattern(assistantCompanyChannel, 1)
const ASSISTANT_USER = slugPattern(assistantUserChannel, 1)
const GARIMPEIRO_COMPANY = slugPattern(garimpeiroCompanyChannel, 1)

/** Canais por tipo, a partir do slug (os ids vêm só do slug; nomes do banco). */
export function classifyChannels(slugs: readonly string[]) {
    const out = {
        salesGlobal: false,
        assistantGlobal: false,
        garimpeiroGlobal: false,
        companies: new Set<string>(),
        contacts: [] as { companyId: string; id: string }[],
        assistantCompanies: new Set<string>(),
        assistantUsers: new Set<string>(),
        garimpeiroCompanies: new Set<string>(),
    }
    for (const slug of slugs) {
        let match: RegExpMatchArray | null
        if (slug === GLOBAL_CHANNEL) out.salesGlobal = true
        else if (slug === ASSISTANT_GLOBAL_CHANNEL) out.assistantGlobal = true
        else if (slug === GARIMPEIRO_GLOBAL_CHANNEL) out.garimpeiroGlobal = true
        else if ((match = slug.match(CONTACT))) out.contacts.push({ companyId: match[1]!, id: match[2]! })
        else if ((match = slug.match(COMPANY))) out.companies.add(match[1]!)
        else if ((match = slug.match(ASSISTANT_COMPANY))) out.assistantCompanies.add(match[1]!)
        else if ((match = slug.match(ASSISTANT_USER))) out.assistantUsers.add(match[1]!)
        else if ((match = slug.match(GARIMPEIRO_COMPANY))) out.garimpeiroCompanies.add(match[1]!)
    }
    return out
}

const MAX_CHANNEL_PAGES = 20

/** Todos os canais que o token de app alcança (paginado, com teto). */
async function listAllChannels(client: EngramindClient): Promise<string[]> {
    const slugs: string[] = []
    let cursor: string | null = null
    for (let page = 0; page < MAX_CHANNEL_PAGES; page++) {
        const result = await client.channels.list(cursor ? { cursor } : undefined)
        slugs.push(...result.channels.map((channel) => channel.slug))
        cursor = result.next_cursor
        if (!cursor) break
    }
    return slugs
}

/** Rótulos legíveis de todos os canais da rede do app (nomes de empresas, contatos e pessoas; nunca o id). */
export async function appUniverseLabels(options: { client?: EngramindClient | null } = {}): Promise<Record<string, ChannelLabel>> {
    const client = options.client === undefined ? await engramindAppClient() : options.client
    if (!client) return {}
    const kinds = classifyChannels(await listAllChannels(client))
    await dbConnect()
    const companyIds = [...new Set([...kinds.companies, ...kinds.assistantCompanies, ...kinds.garimpeiroCompanies, ...kinds.contacts.map((item) => item.companyId)])]
    const [companies, contacts, people] = await Promise.all([
        companyIds.length ? (Company.find({ _id: { $in: companyIds.map((id) => new Types.ObjectId(id)) } }).select("_id nome").lean() as unknown as Promise<Array<{ _id: Types.ObjectId; nome?: string }>>) : [],
        kinds.contacts.length ? (Contact.find({ _id: { $in: kinds.contacts.map((item) => new Types.ObjectId(item.id)) } }).select("_id nome").lean() as unknown as Promise<Array<{ _id: Types.ObjectId; nome?: string }>>) : [],
        userDisplayNames(kinds.assistantUsers),
    ])
    const companyName = new Map(companies.map((row) => [String(row._id), row.nome]))
    const contactName = new Map(contacts.map((row) => [String(row._id), row.nome]))
    const { assistantDisplayName } = await import("./bootstrap")
    const labels = agentChannelLabels({
        assistantName: await assistantDisplayName(),
        salesGlobal: kinds.salesGlobal,
        companies: [...kinds.companies].map((id) => ({ id, nome: companyName.get(id) })),
        contacts: kinds.contacts.map((item) => ({ ...item, nome: contactName.get(item.id) })),
        assistantGlobal: kinds.assistantGlobal,
        assistantCompanies: [...kinds.assistantCompanies].map((id) => ({ id, nome: companyName.get(id) })),
        assistantUsers: [...kinds.assistantUsers].map((id) => ({ id, nome: people.get(id) })),
        garimpeiroGlobal: kinds.garimpeiroGlobal,
        garimpeiroCompanies: [...kinds.garimpeiroCompanies].map((id) => ({ id, nome: companyName.get(id) })),
    })
    return Object.fromEntries(labels)
}
