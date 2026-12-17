import { dbConnect } from "@/lib/db"
import { MetaWebhookState, type MetaWebhookOutcome } from "@/lib/db/models/MetaWebhookState"
import { integrationDebug } from "@/lib/integrations/debug"
import { logger } from "@/lib/logger"
import { processInboundEvent } from "../inbound/inbound-service"
import { processEchoEvent } from "../inbound/phone-echo-service"
import { processContactSyncEvent, processHistoryEvent } from "../inbound/coexistence-sync-service"
import { applyStatusEvent } from "../status/message-status-service"
import { applyTemplateWebhookUpdates } from "../templates/template-service"
import { applyAccountEvents } from "./account-events"
import { resolveWebhookSecretGroups } from "./app-secret-index"
import { extractWebhookOrigins } from "./webhook-origins"
import { parseMetaWebhook } from "./webhook-parser"
import { isAuthenticWebhook, isWellFormedSignature } from "./webhook-signature"

/**
 * POST do webhook da Meta: assinatura → leitura → processamento. Nada é processado antes da
 * assinatura válida (401). Com assinatura válida a Meta SEMPRE recebe 200 (evita reenvio infinito):
 * número não cadastrado, status de mensagem desconhecida e falha de um item são descartados com
 * registro no debug da integração Meta e na situação do último evento.
 */

const dbg = integrationDebug("meta")

export interface WebhookResult {
    status: 200 | 401
    outcome: MetaWebhookOutcome
    detail: string
}

/**
 * Recusas por assinatura (endpoint público): no máximo uma gravação por minuto por processo. As
 * recusas dentro da janela se acumulam e são gravadas juntas no fim dela (timer), com a data da
 * última. Em instância reciclada antes do fim da janela o acumulado se perde — por isso o cartão
 * mostra a contagem como aproximada.
 */
export const INVALID_SIGNATURE_WRITE_MS = 60_000
let lastInvalidWrite = 0
let pendingInvalid = 0
let pendingLastAt = 0
let flushTimer: ReturnType<typeof setTimeout> | null = null

async function flushInvalidSignatures(now: number) {
    if (pendingInvalid === 0) return
    const count = pendingInvalid
    const lastAt = pendingLastAt
    lastInvalidWrite = now
    pendingInvalid = 0
    try {
        await dbConnect()
        await MetaWebhookState.updateOne({ _id: "global" }, { $set: { lastInvalidSignatureAt: new Date(lastAt) }, $inc: { invalidSignatureCount: count } }, { upsert: true })
    } catch (error) {
        logger.warn({ err: error, count }, "[meta] Recusa por assinatura não gravada")
    }
}

/** Recusa por assinatura: só contador e data à parte (o último evento autêntico continua visível). */
async function recordInvalidSignature(now = Date.now()) {
    pendingInvalid += 1
    pendingLastAt = now
    const wait = lastInvalidWrite + INVALID_SIGNATURE_WRITE_MS - now
    if (wait <= 0) return flushInvalidSignatures(now)
    if (!flushTimer) {
        flushTimer = setTimeout(() => {
            flushTimer = null
            void flushInvalidSignatures(Date.now())
        }, wait)
        flushTimer.unref?.()
    }
}

/** Só para testes: zera o limitador de gravação das recusas. */
export function resetInvalidSignatureThrottle() {
    if (flushTimer) clearTimeout(flushTimer)
    flushTimer = null
    lastInvalidWrite = 0
    pendingInvalid = 0
    pendingLastAt = 0
}

async function recordState(outcome: MetaWebhookOutcome, detail: string) {
    try {
        await dbConnect()
        const now = new Date()
        await MetaWebhookState.updateOne(
            { _id: "global" },
            { $set: { lastEventAt: now, lastOutcome: outcome, lastDetail: detail.slice(0, 300), ...(outcome === "processado" ? { lastProcessedAt: now } : {}) } },
            { upsert: true },
        )
    } catch (error) {
        logger.warn({ err: error }, "[meta] Situação do webhook não gravada")
    }
}

/** Assinatura do corpo bruto: `null` = autêntico; senão o 401 a devolver. */
export async function authenticateMetaWebhook(rawBody: Buffer, signature: string | null): Promise<WebhookResult | null> {
    if (!isWellFormedSignature(signature)) {
        dbg.warn("Webhook recusado: assinatura ausente ou malformada")
        await recordInvalidSignature()
        return { status: 401, outcome: "assinatura_invalida", detail: "Assinatura ausente ou malformada" }
    }
    const origins = extractWebhookOrigins(rawBody.toString("utf8"))
    const groups = await resolveWebhookSecretGroups(origins)
    if (!isAuthenticWebhook(rawBody, signature, groups)) {
        dbg.warn(`Webhook recusado: assinatura inválida (${origins.length} origem(ns), ${groups.reduce((total, group) => total + group.secrets.length, 0)} segredo(s) testado(s))`)
        await recordInvalidSignature()
        return { status: 401, outcome: "assinatura_invalida", detail: "Assinatura inválida" }
    }
    return null
}

/** Processa um corpo já autenticado (cada item isolado: a falha de um não derruba os outros). */
export async function processMetaWebhookBody(rawBody: Buffer, arrivedAt: Date = new Date()): Promise<WebhookResult> {
    const text = rawBody.toString("utf8")
    let body: unknown
    try {
        body = JSON.parse(text)
    } catch {
        await recordState("descartado", "Corpo não é JSON")
        return { status: 200, outcome: "descartado", detail: "Corpo não é JSON" }
    }
    const parsed = parseMetaWebhook(body)
    const counts = { mensagens: 0, descartadas: 0, ecos: 0, historico: 0, contatos: 0, status: 0, templates: 0, conta: 0, erros: 0 }
    for (const event of parsed.messages) {
        try {
            const result = await processInboundEvent(event, arrivedAt)
            if (result.outcome === "descartada") counts.descartadas += 1
            else counts.mensagens += 1
            counts.erros += result.failures ?? 0
        } catch (error) {
            counts.erros += 1
            dbg.error("Falha ao processar mensagem recebida", error)
            logger.error({ err: error }, "[meta] Falha ao processar mensagem recebida")
        }
    }
    // Eco de coexistência (ZC-51): mensagem enviada pelo app WhatsApp Business no celular.
    for (const event of parsed.echoes) {
        try {
            const result = await processEchoEvent(event)
            if (result.outcome === "registrada") counts.ecos += 1
            counts.erros += result.failures
        } catch (error) {
            counts.erros += 1
            dbg.error("Falha ao registrar mensagem enviada pelo celular", error)
            logger.error({ err: error }, "[meta] Falha ao registrar mensagem enviada pelo celular")
        }
    }
    // Coexistência (ZC-81): histórico e contatos do app WhatsApp Business pedidos na conexão.
    for (const event of parsed.history) {
        try {
            const result = await processHistoryEvent(event)
            counts.historico += result.imported
            counts.erros += result.failures
        } catch (error) {
            counts.erros += 1
            dbg.error("Falha ao importar o histórico do app", error)
            logger.error({ err: error }, "[meta] Falha ao importar o histórico do app")
        }
    }
    for (const event of parsed.contactSyncs) {
        try {
            const result = await processContactSyncEvent(event)
            counts.contatos += result.applied
            counts.erros += result.failures
        } catch (error) {
            counts.erros += 1
            dbg.error("Falha ao aplicar os contatos do app", error)
            logger.error({ err: error }, "[meta] Falha ao aplicar os contatos do app")
        }
    }
    for (const event of parsed.statuses) {
        try {
            if ((await applyStatusEvent(event)) === "updated") counts.status += 1
        } catch (error) {
            counts.erros += 1
            dbg.error("Falha ao aplicar status", error)
        }
    }
    try {
        counts.templates = parsed.templates.length ? await applyTemplateWebhookUpdates(parsed.templates) : 0
        counts.conta = parsed.accounts.length ? await applyAccountEvents(parsed.accounts) : 0
    } catch (error) {
        counts.erros += 1
        dbg.error("Falha ao aplicar evento de template/conta", error)
    }
    const nothing = counts.mensagens + counts.ecos + counts.historico + counts.contatos + parsed.history.length + parsed.contactSyncs.length + counts.status + counts.templates + counts.conta === 0
    const outcome: MetaWebhookOutcome = counts.erros > 0 ? "erro" : nothing ? "descartado" : "processado"
    const detail = `${counts.mensagens} mensagem(ns), ${counts.ecos} pelo celular, ${counts.historico} do histórico, ${counts.contatos} contato(s) do app, ${counts.status} status, ${counts.templates} template(s), ${counts.conta} conta(s), ${counts.descartadas} descartada(s), ${counts.erros} erro(s)`
    dbg.info(`Webhook ${outcome}: ${detail}`)
    await recordState(outcome, detail)
    return { status: 200, outcome, detail }
}

/** Assinatura e processamento na mesma chamada (scripts e testes). */
export async function handleMetaWebhook(rawBody: Buffer, signature: string | null): Promise<WebhookResult> {
    return (await authenticateMetaWebhook(rawBody, signature)) ?? processMetaWebhookBody(rawBody)
}
