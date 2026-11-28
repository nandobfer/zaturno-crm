import { after } from "next/server"
import { isConsumedEvent, type DedupeStore, type WebhookEvent } from "@engramind/client/server"
import { dbConnect } from "@/lib/db"
import { parseAssistantChannel, parseMemoryChannel } from "../constants"
import { EngramindWebhookEvent } from "./models"
import { engramindLog, messageOf, publishEngramind } from "./shared"

/**
 * Webhook do Engramind (`POST /api/engramind/webhook`): público, autenticado só pela assinatura
 * (`Engramind-Signature`, HMAC-SHA256 de `t + "." + corpo`, janela de 300 s; sem assinatura válida → `401`
 * sem corpo). Evento repetido (mesmo `id`, guardado 24 h em `engramind_webhook_events`) é descartado.
 * Um `memory.*` (menos `memory.consumed`) de um canal do Agente Vendedor ou do Agente Assistente:
 * - marca o contexto em cache do canal como sujo;
 * - recalcula as similares da memória (universos, ZC-36) ou a tira do cache, depois da resposta e do aviso;
 * - avisa as telas pelo Pusher (só ids): global e assistente → canal da integração de IA; empresa → canal da
 *   empresa; contato → as conversas do contato e a ficha do cliente (o contato é conferido na empresa do canal).
 * Cobre as edições feitas fora do CRM (rede de memórias no Opex) e o título do Redator ficando pronto.
 */

const mongoDedupe: DedupeStore = {
    async seen(id) {
        try {
            await dbConnect()
            await EngramindWebhookEvent.create({ _id: id, type: "webhook", receivedAt: new Date() })
            return false
        } catch (error) {
            if ((error as { code?: number }).code === 11000) {
                engramindLog.info({ id }, "[engramind] evento do webhook repetido: descartado")
                return true
            }
            engramindLog.warn({ err: messageOf(error) }, "[engramind] registro do evento do webhook falhou")
            return false
        }
    },
}

async function notifyScreens(channel: string): Promise<void> {
    const assistant = parseAssistantChannel(channel)
    if (assistant) {
        const [{ publishToChannels, integrationChannel }, { AI_MEMORIES_UPDATED_EVENT }] = await Promise.all([import("@/lib/pusher/channels"), import("@/features/ai/constants")])
        await publishToChannels([integrationChannel("ai")], AI_MEMORIES_UPDATED_EVENT, { escopo: `assistente-${assistant.kind}` })
        return
    }
    const ref = parseMemoryChannel(channel)
    if (!ref) return
    if (ref.kind === "global") {
        const [{ publishToChannels, integrationChannel }, { AI_MEMORIES_UPDATED_EVENT }] = await Promise.all([import("@/lib/pusher/channels"), import("@/features/ai/constants")])
        await publishToChannels([integrationChannel("ai")], AI_MEMORIES_UPDATED_EVENT, { escopo: "global" })
        return
    }
    if (ref.kind === "empresa") {
        const [{ publishCompanyEvent }, { SALES_AGENT_MEMORIES_EVENT }] = await Promise.all([import("@/lib/pusher/channels"), import("@/features/sales-agent/constants")])
        await publishCompanyEvent({ companyId: ref.companyId, filialId: null, event: SALES_AGENT_MEMORIES_EVENT, payload: {} })
        return
    }
    const { notifyContactMemories } = await import("@/features/sales-agent/services/contact-memory-notify")
    await notifyContactMemories(ref.companyId, ref.contactId)
}

/**
 * Trabalho depois da resposta: `after` do Next (na Vercel, mantido vivo até terminar); fora de uma requisição (testes,
 * scripts), roda solto. Falha vira aviso no log, nunca erro do webhook.
 */
function runAfterResponse(task: () => Promise<unknown>): void {
    const run = () => task().catch((error: unknown) => engramindLog.warn({ err: messageOf(error) }, "[engramind] similares não atualizadas pelo webhook"))
    try {
        after(run)
    } catch {
        void run()
    }
}

export async function onWebhookEvent(event: WebhookEvent): Promise<void> {
    if (isConsumedEvent(event.type)) return
    if (event.type.startsWith("memory.") && event.channel) {
        const { markContextDirty } = await import("./memory-context")
        await markContextDirty(event.channel).catch((error: unknown) => engramindLog.warn({ err: messageOf(error) }, "[engramind] contexto não marcado como sujo"))
        const channel = event.channel
        // As telas são avisadas antes: o recálculo das similares (até 50 leituras no Engramind) não atrasa a resposta
        // do webhook nem o aviso. Ele roda depois da resposta e, quando muda o cache, avisa as telas de novo.
        await notifyScreens(channel).catch((error: unknown) => engramindLog.warn({ err: messageOf(error) }, "[engramind] aviso das memórias não publicado"))
        runAfterResponse(async () => {
            const { onRelatedMemoryEvent } = await import("./related-memories")
            if (await onRelatedMemoryEvent(event)) await notifyScreens(channel)
        })
        return
    }
    await publishEngramind({ type: event.type })
}

let handler: ((request: Request) => Promise<Response>) | null = null

/** Assinatura e segredo pelo módulo `@nandobfer/integracoes/engramind` (ZC-71); o efeito de cada evento é do CRM. */
export async function handleWebhook(request: Request): Promise<Response> {
    if (!handler) {
        await import("@/lib/integrations/runtime")
        const { createEngramindWebhook } = await import("@nandobfer/integracoes/engramind/server")
        handler = createEngramindWebhook({ dedupe: mongoDedupe, onEvent: onWebhookEvent })
    }
    return handler(request)
}
