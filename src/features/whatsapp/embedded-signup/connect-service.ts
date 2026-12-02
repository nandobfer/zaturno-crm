import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { isSecretBoxConfigured } from "@/lib/crypto/secretBox"
import { WhatsAppNumber, type IWhatsAppNumber } from "@/lib/db/models/WhatsAppNumber"
import { loggerFor } from "@/lib/logger"
import { assertCanAdd } from "@/features/company-plan/services/plan-limits"
import { checkToken, phoneNumberBelongsToWaba, readNumberSnapshot, subscribeApp, type NumberCredentialsInput, type NumberSnapshot } from "../meta/account-validation"
import { ensureCloudApiRegistered, persistValidatedNumber, sameNumberRegistered, toNumberDto, type RegistrationDecision } from "../numbers/number-service"
import type { EmbeddedSignupFormData } from "../numbers/schemas"
import type { WhatsAppNumberDto } from "../numbers/types"
import { syncCoexistenceOfNumber } from "./coexistence-sync"
import { EMBEDDED_SIGNUP_UNAVAILABLE_MESSAGE, getEmbeddedSignupSecrets } from "./config"
import { exchangeCodeForToken } from "./exchange-code"
import { openPinSession } from "./session-store"
import { atStep, stepFailure } from "./steps"
import { EMBEDDED_SIGNUP_ERROR, type EmbeddedSignupFinishEvent } from "./types"

/**
 * Cadastro incorporado (Embedded Signup da Meta, ZC-81). O navegador conclui o fluxo da Meta e manda o `code` com o
 * WABA ID e o Phone Number ID; daqui em diante o servidor faz tudo, sem passo manual:
 *
 *   0. pré-checagens no banco (antes de gastar o code, que vale ~30 s): permissão, integração, chave de cifra, número já
 *      cadastrado e limite do plano;
 *   1. `troca_codigo`: code → token de negócio com o App do Zaturno;
 *   2. `validacao_token`: `debug_token` (app, escopos e acesso à WABA);
 *   3. `leitura_numero`: nó do número e número dentro da WABA;
 *   4. `inscricao_webhook`: app do Zaturno assinado na WABA (eventos no `/api/webhooks/meta`);
 *   5. `registro`: `/register` com o PIN conhecido ou gerado; verificação em duas etapas definida fora → sessão pendente e
 *      409 `TWO_STEP_PIN_REQUIRED` (a tela pede o PIN). Coexistência com o app WhatsApp Business: sem `/register`;
 *   6. `cadastro`: a mesma gravação do cadastro manual (`persistValidatedNumber`), `origem: "embedded_signup"`.
 *
 * Qualquer recusa → nada gravado e a etapa em `details.etapa`. Na coexistência, depois de gravar, pede à Meta os
 * contatos e o histórico do app; falha nisso não desfaz a conexão. O code, o token e o PIN nunca saem do servidor.
 */

const COEXISTENCE_EVENT: EmbeddedSignupFinishEvent = "FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING"

/** Pré-checagens que valem para a conexão e para a conclusão com PIN (só banco e configuração). */
export async function assertCanConnect(ctx: CompanyContext, phoneNumberId: string): Promise<{ appId: string; appSecret: string }> {
    if (!ctx.can("settings.whatsapp.edit")) throw new DomainError(403, "Você não tem permissão para cadastrar números de WhatsApp")
    const app = await getEmbeddedSignupSecrets()
    if (!app) throw new DomainError(409, EMBEDDED_SIGNUP_UNAVAILABLE_MESSAGE, EMBEDDED_SIGNUP_ERROR.unavailable)
    if (!isSecretBoxConfigured()) throw new DomainError(409, "Configure INTEGRATIONS_ENCRYPTION_KEY para guardar as credenciais do WhatsApp", "ENCRYPTION_KEY_MISSING")
    await dbConnect()
    if (await WhatsAppNumber.exists({ companyId: new Types.ObjectId(ctx.companyId), phoneNumberId })) throw sameNumberRegistered()
    await assertCanAdd(ctx.companyId, "numeros_whatsapp")
    return app
}

/** Etapas 3 (leitura) — reaproveitada na conclusão com PIN. */
export async function readConnectedNumber(credentials: NumberCredentialsInput): Promise<NumberSnapshot> {
    const read = await readNumberSnapshot(credentials)
    if (!read.ok) throw stepFailure("leitura_numero", read)
    const membership = await phoneNumberBelongsToWaba(credentials)
    if (membership !== true) throw stepFailure("leitura_numero", membership)
    return read.snapshot
}

/** Etapa 6 — grava pelo mesmo caminho do cadastro manual e, na coexistência, pede a sincronização ao app. */
export async function saveConnectedNumber(
    ctx: CompanyContext,
    input: { credentials: NumberCredentialsInput; snapshot: NumberSnapshot; decision: RegistrationDecision; rotulo: string | null; coexistencia: boolean },
): Promise<WhatsAppNumberDto> {
    const now = new Date()
    const saved = await atStep("cadastro", () =>
        persistValidatedNumber(ctx, {
            credentials: input.credentials,
            snapshot: input.snapshot,
            decision: input.decision,
            rotulo: input.rotulo,
            origem: "embedded_signup",
            existing: null,
            auditExtra: { coexistencia: input.coexistencia },
            extraSet: input.coexistencia ? { coexistencia: { conectadoEm: now, contatos: null, historico: null } } : undefined,
        }),
    )
    if (!input.coexistencia) return saved
    const doc = (await WhatsAppNumber.findOne({ _id: new Types.ObjectId(saved.id), companyId: new Types.ObjectId(ctx.companyId) }).lean()) as IWhatsAppNumber | null
    if (!doc) return saved
    try {
        return toNumberDto(await syncCoexistenceOfNumber(doc, now))
    } catch (error) {
        loggerFor({ companyId: ctx.companyId }).warn({ err: error, numberId: saved.id }, "[whatsapp] Sincronização da coexistência não pedida")
        return saved
    }
}

export async function connectEmbeddedSignupNumber(ctx: CompanyContext, input: EmbeddedSignupFormData): Promise<WhatsAppNumberDto> {
    const app = await assertCanConnect(ctx, input.phoneNumberId)
    const log = loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId })

    const exchanged = await exchangeCodeForToken(input.code, app)
    if (!exchanged.ok) throw stepFailure("troca_codigo", exchanged)
    const credentials: NumberCredentialsInput = { wabaId: input.wabaId, phoneNumberId: input.phoneNumberId, accessToken: exchanged.accessToken, appId: app.appId, appSecret: app.appSecret }

    const token = await checkToken(credentials)
    if (token !== true) throw stepFailure("validacao_token", token)
    const snapshot = await readConnectedNumber(credentials)
    const subscription = await subscribeApp(credentials.wabaId, credentials.accessToken)
    if (subscription !== true) throw stepFailure("inscricao_webhook", subscription)

    const coexistencia = input.evento === COEXISTENCE_EVENT
    const decision: RegistrationDecision = coexistencia
        ? { registration: { outcome: "already_registered", checkedAt: new Date(), registeredAt: null, warning: null }, pin: null, propagate: false }
        : await atStep("registro", () => ensureCloudApiRegistered(credentials, snapshot, null, null))

    // D1: o PIN gerado foi recusado (verificação em duas etapas definida fora): nada é gravado, a tela pede o PIN.
    if (decision.registration.outcome === "registered_externally") {
        const sessaoId = await openPinSession(ctx, { wabaId: input.wabaId, phoneNumberId: input.phoneNumberId, evento: input.evento, rotulo: input.rotulo || null, appId: app.appId, accessToken: credentials.accessToken })
        log.info({ phoneNumberId: input.phoneNumberId }, "[whatsapp] Cadastro incorporado aguardando o PIN de duas etapas")
        throw new DomainError(
            409,
            "Este número já tem verificação em duas etapas. Informe o PIN de 6 dígitos para concluir a conexão.",
            EMBEDDED_SIGNUP_ERROR.pinRequired,
            { etapa: "registro", sessaoId },
        )
    }

    const number = await saveConnectedNumber(ctx, { credentials, snapshot, decision, rotulo: input.rotulo || null, coexistencia })
    log.info({ numberId: number.id, coexistencia }, "[whatsapp] Número conectado pelo Cadastro incorporado")
    return number
}
