import { z } from "zod"
import { DomainError } from "@/lib/auth/company-route"
import { getIntegrationConfig } from "@/lib/integrations/config"
import { debugFetch, integrationDebug } from "@/lib/integrations/debug"
import { loggerFor } from "@/lib/logger"
import { EVOLUTION_INTEGRATION_ID, WHATSAPP_WEB_UNAVAILABLE, WHATSAPP_WEB_UNAVAILABLE_MESSAGE } from "../constants"
import {
    evolutionBase64Schema,
    evolutionChatSchema,
    evolutionConnectSchema,
    evolutionConnectionStateSchema,
    evolutionInfoSchema,
    evolutionInstancesSchema,
    evolutionMessagesPageSchema,
    evolutionMessageSchema,
    evolutionProfileSchema,
    evolutionSentSchema,
    evolutionWebhookSchema,
    type EvolutionMessage,
    type EvolutionMessageKey,
    type EvolutionSettings,
} from "../evolution-dto"

/**
 * Cliente HTTP da Evolution API v2 (copiado do Opex, `server/client.ts`). A chave global vai no header `apikey` e
 * nunca chega ao debug (cabeçalhos, query e corpos ficam de fora). Erros viram `EvolutionError`; as rotas da empresa
 * só mostram a mensagem neutra do WhatsApp Web (o detalhe técnico fica no log e no debug da integração).
 */

export interface EvolutionTarget {
    baseUrl: string
    apiKey: string
}

export type EvolutionErrorCode = "UNREACHABLE" | "UNAUTHORIZED" | "NOT_FOUND" | "BAD_REQUEST" | "UPSTREAM" | "NOT_CONFIGURED" | "INVALID_RESPONSE" | "TIMEOUT"

export class EvolutionError extends Error {
    constructor(
        message: string,
        readonly status: number | null,
        readonly code: EvolutionErrorCode,
    ) {
        super(message)
        this.name = "EvolutionError"
    }
}

/** Alvo a partir da integração salva (endereço + chave). */
export async function evolutionTarget(): Promise<EvolutionTarget> {
    const config = await getIntegrationConfig(EVOLUTION_INTEGRATION_ID)
    const baseUrl = config.serverUrl?.trim().replace(/\/+$/, "")
    if (!baseUrl) throw new EvolutionError("Configure o endereço do servidor em Integrações › Evolution API", null, "NOT_CONFIGURED")
    if (!config.apiKey) throw new EvolutionError("Configure a chave global em Integrações › Evolution API", null, "NOT_CONFIGURED")
    return { baseUrl, apiKey: config.apiKey }
}

export interface CallOptions {
    target?: EvolutionTarget
    signal?: AbortSignal
    timeoutMs?: number
    query?: Record<string, string | undefined>
    body?: unknown
    label?: string
}

/** Chamada crua: valida a resposta com `schema`. */
export async function evolutionCall<S extends z.ZodType>(method: "GET" | "POST" | "PUT" | "DELETE", path: string, schema: S, options: CallOptions = {}): Promise<z.infer<S>> {
    const target = options.target ?? (await evolutionTarget())
    const url = new URL(`${target.baseUrl}${path}`)
    for (const [key, value] of Object.entries(options.query ?? {})) if (value !== undefined) url.searchParams.set(key, value)
    const signal = AbortSignal.any([options.signal ?? new AbortController().signal, AbortSignal.timeout(options.timeoutMs ?? 20_000)])
    const dbg = integrationDebug(EVOLUTION_INTEGRATION_ID)
    const label = options.label ?? "Evolution"
    let response: Response
    try {
        // Nunca envie cabeçalhos (chave), query, corpos (texto das mensagens) ou erros crus ao debug.
        const safeDebug = {
            ...dbg,
            request: () => dbg.request(`${label}: ${method}`),
            response: (_message: string, data?: unknown) => dbg.response(`${label}: resposta recebida`, { status: (data as { status?: number } | undefined)?.status }),
            error: () => dbg.error(`${label}: falha de rede`),
        }
        response = await debugFetch(safeDebug, label, url.toString(), {
            method,
            headers: { apikey: target.apiKey, ...(options.body !== undefined ? { "content-type": "application/json" } : {}) },
            body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
            signal,
            cache: "no-store",
            redirect: "error",
        })
    } catch (error) {
        if ((error as { name?: string })?.name === "TimeoutError") throw new EvolutionError("A Evolution API não respondeu a tempo", null, "TIMEOUT")
        throw new EvolutionError("Evolution API fora do alcance. Confira o endereço e tente novamente.", null, "UNREACHABLE")
    }
    const text = await response.text()
    let payload: unknown = null
    if (text) {
        try {
            payload = JSON.parse(text)
        } catch {
            payload = text
        }
    }
    if (!response.ok) {
        const detail = `HTTP ${response.status}`
        if (response.status === 401 || response.status === 403) throw new EvolutionError("Chave da Evolution API recusada: confira a chave global", response.status, "UNAUTHORIZED")
        if (response.status === 404) throw new EvolutionError(`Não encontrado na Evolution API: ${detail}`, 404, "NOT_FOUND")
        if (response.status === 400) throw new EvolutionError(`A Evolution API recusou o pedido: ${detail}`, 400, "BAD_REQUEST")
        throw new EvolutionError(`Erro da Evolution API: ${detail}`, response.status, "UPSTREAM")
    }
    const parsed = schema.safeParse(payload)
    if (!parsed.success) {
        dbg.warn(`${label}: resposta fora do formato esperado`, { issues: parsed.error.issues.slice(0, 3) })
        throw new EvolutionError("Resposta inesperada da Evolution API", response.status, "INVALID_RESPONSE")
    }
    return parsed.data
}

/**
 * Converte a falha da Evolution no erro da empresa: sempre a mensagem neutra "O WhatsApp Web não está disponível no
 * momento. Fale com o suporte." (503), sem detalhe técnico. O detalhe vai para o log com a empresa.
 */
export function toDomainError(error: unknown, context: { companyId?: string; action?: string } = {}): never {
    if (error instanceof EvolutionError) {
        loggerFor({ companyId: context.companyId }).warn({ code: error.code, status: error.status, err: error.message, action: context.action }, "[whatsapp-web] Falha na Evolution API")
        throw new DomainError(503, WHATSAPP_WEB_UNAVAILABLE_MESSAGE, WHATSAPP_WEB_UNAVAILABLE)
    }
    throw error
}

const inst = (name: string) => encodeURIComponent(name)
/** Resposta que o Zaturno não usa (só o status HTTP importa). */
const anyPayload = z.unknown()

type Quoted = { quotedId?: string | null }
const quoted = (input: Quoted) => (input.quotedId ? { quoted: { key: { id: input.quotedId } } } : {})

export const evolution = {
    info: (options?: CallOptions) => evolutionCall("GET", "/", evolutionInfoSchema, { label: "Versão", ...options }),
    fetchInstances: (options?: CallOptions) => evolutionCall("GET", "/instance/fetchInstances", evolutionInstancesSchema, { label: "Instâncias", ...options }),
    createInstance: (name: string, settings: EvolutionSettings, options?: CallOptions) =>
        evolutionCall("POST", "/instance/create", anyPayload, {
            label: "Criar instância",
            body: { instanceName: name, integration: "WHATSAPP-BAILEYS", qrcode: false, ...settings },
            ...options,
        }),
    connect: (name: string, number?: string, options?: CallOptions) =>
        evolutionCall("GET", `/instance/connect/${inst(name)}`, evolutionConnectSchema, { label: "Conectar", query: { number: number?.replace(/\D/g, "") || undefined }, ...options }),
    connectionState: (name: string, options?: CallOptions) => evolutionCall("GET", `/instance/connectionState/${inst(name)}`, evolutionConnectionStateSchema, { label: "Estado", ...options }),
    restart: (name: string, options?: CallOptions) => evolutionCall("POST", `/instance/restart/${inst(name)}`, anyPayload, { label: "Reiniciar", ...options }),
    logout: (name: string, options?: CallOptions) => evolutionCall("DELETE", `/instance/logout/${inst(name)}`, anyPayload, { label: "Desconectar", ...options }),
    deleteInstance: (name: string, options?: CallOptions) => evolutionCall("DELETE", `/instance/delete/${inst(name)}`, anyPayload, { label: "Excluir instância", ...options }),
    setSettings: (name: string, settings: EvolutionSettings, options?: CallOptions) =>
        evolutionCall("POST", `/settings/set/${inst(name)}`, anyPayload, { label: "Gravar opções", body: settings, ...options }),
    findWebhook: (name: string, options?: CallOptions) => evolutionCall("GET", `/webhook/find/${inst(name)}`, evolutionWebhookSchema.nullable(), { label: "Webhook", ...options }),
    setWebhook: (name: string, input: { url: string; events: readonly string[]; headers: Record<string, string> }, options?: CallOptions) =>
        evolutionCall("POST", `/webhook/set/${inst(name)}`, anyPayload, {
            label: "Registrar webhook",
            body: { webhook: { enabled: true, url: input.url, events: input.events, headers: input.headers, byEvents: false, base64: false } },
            ...options,
        }),
    sendText: (name: string, input: { number: string; text: string; linkPreview?: boolean } & Quoted, options?: CallOptions) =>
        evolutionCall("POST", `/message/sendText/${inst(name)}`, evolutionSentSchema, {
            label: "Enviar texto",
            body: { number: input.number, text: input.text, ...(input.linkPreview === false ? { linkPreview: false } : {}), ...quoted(input) },
            ...options,
        }),
    sendMedia: (name: string, input: { number: string; mediatype: "image" | "video" | "document"; mimetype: string; media: string; caption?: string; fileName?: string } & Quoted, options?: CallOptions) =>
        evolutionCall("POST", `/message/sendMedia/${inst(name)}`, evolutionSentSchema, {
            label: "Enviar mídia",
            timeoutMs: 60_000,
            body: {
                number: input.number,
                mediatype: input.mediatype,
                mimetype: input.mimetype,
                media: input.media,
                ...(input.caption ? { caption: input.caption } : {}),
                ...(input.fileName ? { fileName: input.fileName } : {}),
                ...quoted(input),
            },
            ...options,
        }),
    sendWhatsAppAudio: (name: string, input: { number: string; audio: string } & Quoted, options?: CallOptions) =>
        evolutionCall("POST", `/message/sendWhatsAppAudio/${inst(name)}`, evolutionSentSchema, { label: "Enviar áudio", timeoutMs: 60_000, body: { number: input.number, audio: input.audio, ...quoted(input) }, ...options }),
    sendSticker: (name: string, input: { number: string; sticker: string } & Quoted, options?: CallOptions) =>
        evolutionCall("POST", `/message/sendSticker/${inst(name)}`, evolutionSentSchema, { label: "Enviar figurinha", timeoutMs: 60_000, body: { number: input.number, sticker: input.sticker, ...quoted(input) }, ...options }),
    sendReaction: (name: string, input: { key: { remoteJid: string; fromMe: boolean; id: string }; reaction: string }, options?: CallOptions) =>
        evolutionCall("POST", `/message/sendReaction/${inst(name)}`, evolutionSentSchema, { label: "Enviar reação", body: input, ...options }),
    sendLocation: (name: string, input: { number: string; latitude: number; longitude: number; name?: string; address?: string } & Quoted, options?: CallOptions) =>
        evolutionCall("POST", `/message/sendLocation/${inst(name)}`, evolutionSentSchema, {
            label: "Enviar localização",
            body: { number: input.number, latitude: input.latitude, longitude: input.longitude, name: input.name ?? "", address: input.address ?? "", ...quoted(input) },
            ...options,
        }),
    sendContact: (name: string, input: { number: string; contact: Array<{ fullName: string; wuid?: string; phoneNumber: string; organization?: string; email?: string; url?: string }> } & Quoted, options?: CallOptions) =>
        evolutionCall("POST", `/message/sendContact/${inst(name)}`, evolutionSentSchema, { label: "Enviar contato", body: { number: input.number, contact: input.contact, ...quoted(input) }, ...options }),
    sendPresence: (name: string, input: { number: string; presence: "composing" | "paused" | "available"; delay: number }, options?: CallOptions) =>
        evolutionCall("POST", `/chat/sendPresence/${inst(name)}`, anyPayload, { label: "Presença", body: input, ...options }),
    markAsRead: (name: string, keys: Pick<EvolutionMessageKey, "id" | "remoteJid" | "fromMe">[], options?: CallOptions) =>
        evolutionCall("POST", `/chat/markMessageAsRead/${inst(name)}`, anyPayload, {
            label: "Marcar como lida",
            body: { readMessages: keys.map((key) => ({ id: key.id, remoteJid: key.remoteJid, fromMe: key.fromMe })) },
            ...options,
        }),
    findChats: (name: string, options?: CallOptions) => evolutionCall("POST", `/chat/findChats/${inst(name)}`, evolutionChatSchema.array(), { label: "Conversas", body: {}, timeoutMs: 60_000, ...options }),
    fetchProfile: (name: string, number: string, options?: CallOptions) =>
        evolutionCall("POST", `/chat/fetchProfile/${inst(name)}`, evolutionProfileSchema, { label: "Perfil", body: { number }, ...options }),
    mediaBase64: (name: string, messageId: string, options?: CallOptions) =>
        evolutionCall("POST", `/chat/getBase64FromMediaMessage/${inst(name)}`, evolutionBase64Schema, {
            label: "Baixar mídia",
            body: { message: { key: { id: messageId } }, convertToMp4: false },
            timeoutMs: 60_000,
            ...options,
        }),
    /** Uma página de mensagens de uma conversa. */
    findMessages: async (name: string, input: { remoteJid: string; page?: number; pageSize?: number }, options?: CallOptions) => {
        const result = await evolutionCall("POST", `/chat/findMessages/${inst(name)}`, evolutionMessagesPageSchema, {
            label: "Mensagens",
            timeoutMs: 60_000,
            body: { where: { key: { remoteJid: input.remoteJid } }, page: input.page ?? 1, offset: input.pageSize ?? 50 },
            ...options,
        })
        const records: EvolutionMessage[] = []
        for (const raw of result.messages.records) {
            const parsed = evolutionMessageSchema.safeParse(raw)
            if (parsed.success) records.push(parsed.data)
        }
        return { total: result.messages.total, pages: result.messages.pages, page: result.messages.currentPage, records }
    },
}
