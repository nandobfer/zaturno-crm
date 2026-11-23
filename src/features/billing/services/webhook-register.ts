import { randomBytes } from "crypto"
import { DomainError } from "@/lib/auth/company-route"
import { dbConnect, logAuditAction, AcaoAuditoria } from "@/lib/db"
import { BillingGatewayState, gatewayStateId } from "@/lib/db/models/BillingGatewayState"
import { appBaseUrl, isPublicHttpsUrl } from "@/lib/http/app-base-url"
import { integrationDebugChannel } from "@/lib/integrations/catalog"
import { writeManagedSecrets } from "@/lib/integrations/managed-secrets"
import { loggerFor } from "@/lib/logger"
import { isGatewayError } from "@/lib/payments/errors"
import { paymentsWebhookPath } from "@/lib/payments/paths"
import { requirePaymentGateway, secretKeysForMode } from "@/lib/payments/resolve"
import { publishToChannels } from "@/lib/pusher/channels"
import { BILLING_ERROR_CODES, BILLING_MESSAGES, PAYMENTS_STATUS_CHANGED_EVENT } from "../constants"

/**
 * Registro do webhook do gateway pela página da integração (ZC-23, D14). O segredo é gerado pelo Zaturno
 * (64 caracteres, aleatório) e nunca é digitado nem devolvido. "Registrar de novo" gera outro segredo, cria o
 * webhook novo e só depois remove o antigo — durante a troca, os dois segredos são aceitos.
 */

export interface RegisterWebhookResult {
    webhookUrl: string
    registradoEm: string
    /** O webhook antigo não pôde ser removido (continua aceito até a próxima tentativa). */
    avisoRemocao: string | null
}

export async function registerPaymentsWebhook(actor: { userId: string; authId: string }, requestOrigin: string): Promise<RegisterWebhookResult> {
    const { gateway, settings } = await requirePaymentGateway({ requireWebhook: false })
    const url = `${appBaseUrl(requestOrigin)}${paymentsWebhookPath(gateway.id)}`
    if (!isPublicHttpsUrl(url)) throw new DomainError(400, BILLING_MESSAGES.webhookNeedsHttps, BILLING_ERROR_CODES.webhookNeedsHttps)

    const keys = secretKeysForMode(settings.modo)
    const previousSecret = settings.webhookSecret
    const previousWebhookId = settings.webhook?.webhookId ?? null
    const secret = randomBytes(48).toString("base64url")
    const log = loggerFor({ userId: actor.userId })

    // O segredo novo entra antes do registro (a primeira entrega pode chegar logo); o atual continua aceito.
    await writeManagedSecrets("pagamentos", { [keys.atual]: secret, [keys.anterior]: previousSecret }, actor.authId)
    let webhookId: string
    try {
        webhookId = (await gateway.registerWebhook({ url, secret })).webhookId
    } catch (error) {
        await writeManagedSecrets("pagamentos", { [keys.atual]: previousSecret, [keys.anterior]: settings.webhookSecretAnterior }, actor.authId)
        log.warn({ err: isGatewayError(error) ? error.describe() : error }, "[payments] Falha ao registrar o webhook")
        if (isGatewayError(error)) throw new DomainError(502, error.describe(), BILLING_ERROR_CODES.gatewayRejected)
        throw error
    }

    const now = new Date()
    let avisoRemocao: string | null = null
    let webhookAnteriorId: string | null = null
    if (previousWebhookId && previousWebhookId !== webhookId) {
        try {
            await gateway.deleteWebhook(previousWebhookId)
            await writeManagedSecrets("pagamentos", { [keys.anterior]: null }, actor.authId)
        } catch (error) {
            webhookAnteriorId = previousWebhookId
            avisoRemocao = "Não foi possível remover o webhook anterior; ele continua aceito até a próxima tentativa de registro."
            log.warn({ err: isGatewayError(error) ? error.describe() : error }, "[payments] Falha ao remover o webhook anterior")
        }
    } else {
        await writeManagedSecrets("pagamentos", { [keys.anterior]: null }, actor.authId)
    }

    await dbConnect()
    await BillingGatewayState.updateOne(
        { _id: gatewayStateId(gateway.id, settings.modo) },
        { $set: { webhookId, webhookUrl: url, registradoEm: now, registradoPor: actor.userId, webhookAnteriorId } },
        { upsert: true },
    )
    await logAuditAction({
        userId: actor.userId,
        authId: actor.authId,
        entidade: "Integracao",
        entidadeId: "pagamentos",
        acao: AcaoAuditoria.ATUALIZAR,
        dadosAnteriores: { webhook: previousWebhookId ? "(registrado)" : "(não registrado)" },
        dadosNovos: { webhook: "(registrado)", url, modo: settings.modo },
    })
    await publishToChannels([integrationDebugChannel("pagamentos")], PAYMENTS_STATUS_CHANGED_EVENT, { modo: settings.modo })
    return { webhookUrl: url, registradoEm: now.toISOString(), avisoRemocao }
}
