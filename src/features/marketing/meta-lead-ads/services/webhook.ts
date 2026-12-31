import { timingSafeEqual } from "crypto"
import { loggerFor } from "@/lib/logger"
import { isWellFormedSignature, signatureMatches } from "@/features/whatsapp/meta/webhook-signature"
import { getLeadAdsConfig } from "../config"
import { LEAD_ADS } from "../constants"
import { WEBHOOK_OUTCOMES, leadAdsVerifyQuerySchema, leadAdsWebhookSchema, leadgenValueSchema } from "../schemas"
import { parseLosslessJson } from "../utils/lossless-json"
import { storeSubmission } from "./intake-service"
import { kickLeadAdsQueue } from "./processing"

/** Webhook dos formulários da Meta (ZC-96, 3.4): separado do webhook do WhatsApp, com o app e o token próprios. */
export interface WebhookResult {
    status: number
    outcome: (typeof WEBHOOK_OUTCOMES)[number]
}

const sameText = (a: string, b: string) => {
    const [left, right] = [Buffer.from(a), Buffer.from(b)]
    return left.length === right.length && timingSafeEqual(left, right)
}

/** `hub.challenge` quando o token confere; `null` = recusar. */
export async function verifyLeadAdsHandshake(params: Record<string, string>): Promise<string | null> {
    const parsed = leadAdsVerifyQuerySchema.safeParse(params)
    const { verifyToken } = await getLeadAdsConfig()
    return parsed.success && verifyToken && sameText(parsed.data["hub.verify_token"], verifyToken) ? parsed.data["hub.challenge"] : null
}

/** Lê o corpo sem passar do limite, mesmo quando o tamanho declarado mente. `null` = grande demais. */
export async function readLimitedBody(req: Request, limit: number = LEAD_ADS.corpoMaximoBytes): Promise<Buffer | null> {
    if (Number(req.headers.get("content-length") ?? 0) > limit) return null
    const reader = req.body?.getReader()
    if (!reader) return Buffer.alloc(0)
    const chunks: Uint8Array[] = []
    let size = 0
    for (;;) {
        const { done, value } = await reader.read()
        if (done) return Buffer.concat(chunks)
        size += value.byteLength
        if (size > limit) {
            await reader.cancel().catch(() => undefined)
            return null
        }
        chunks.push(value)
    }
}

/** Só responde 200 depois de guardar: em falha, a Meta entrega de novo e a chave impede a repetição. */
export async function receiveLeadAdsWebhook(req: Request): Promise<WebhookResult> {
    const signature = req.headers.get("x-hub-signature-256")
    if (!isWellFormedSignature(signature)) return { status: 401, outcome: "assinatura_invalida" }
    const raw = await readLimitedBody(req)
    if (!raw) return { status: 413, outcome: "corpo_grande" }
    const log = loggerFor({ module: "marketing" })
    let stored = 0
    try {
        const { appSecret } = await getLeadAdsConfig()
        if (!appSecret || !signatureMatches(raw, signature, [appSecret])) return { status: 401, outcome: "assinatura_invalida" }
        let body: unknown
        try {
            body = parseLosslessJson(raw.toString("utf8"))
        } catch {
            return { status: 400, outcome: "corpo_invalido" }
        }
        const parsed = leadAdsWebhookSchema.safeParse(body)
        // Assinado pela Meta, mas de outro assunto: reenviar não mudaria nada.
        if (!parsed.success) return { status: 200, outcome: "recebido" }
        let ignored = 0
        for (const { field, value } of parsed.data.entry.flatMap((entry) => entry.changes)) {
            const lead = field === "leadgen" ? leadgenValueSchema.safeParse(value) : null
            if (lead?.success) stored += await storeSubmission(lead.data)
            else ignored += 1
        }
        if (ignored > 0) log.warn({ ignorados: ignored }, "[lead-ads] Eventos ignorados no webhook")
        return { status: 200, outcome: "recebido" }
    } catch (error) {
        log.error({ erro: error instanceof Error ? error.name : "desconhecido" }, "[lead-ads] Falha ao guardar a entrega: a Meta envia de novo")
        return { status: 503, outcome: "indisponivel" }
    } finally {
        if (stored > 0) kickLeadAdsQueue()
    }
}
