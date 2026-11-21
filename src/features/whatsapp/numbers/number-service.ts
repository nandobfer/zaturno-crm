import { randomInt } from "crypto"
import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { recordAudit } from "@/lib/audit/record"
import { decryptSecret, encryptSecret, isSecretBoxConfigured, type EncryptedSecret } from "@/lib/crypto/secretBox"
import { DomainError, fieldDomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { WhatsAppNumber, type ICloudApiRegistration, type IWhatsAppNumber } from "@/lib/db/models/WhatsAppNumber"
import { publishCompanyEvent } from "@/lib/pusher/channels"
import { loggerFor } from "@/lib/logger"
import { WHATSAPP_NUMBER_EVENT } from "../constants"
import { invalidateAppSecretIndex } from "../meta/app-secret-index"
import {
    checkToken,
    phoneNumberBelongsToWaba,
    readNumberSnapshot,
    registerPhoneNumber,
    subscribeApp,
    type NumberCredentialsInput,
    type NumberSnapshot,
    type ValidationFailure,
} from "../meta/account-validation"
import type { ReadReceiptFormData, WhatsAppNumberFormData } from "./schemas"
import type { WhatsAppNumberDto } from "./types"

/**
 * Cadastro do número de WhatsApp da empresa (Configurações › WhatsApp). Um número por empresa; o
 * mesmo número pode estar em várias empresas, cada uma com o próprio cadastro.
 *
 * Salvar valida TUDO na Meta antes de gravar (AS-5/AS-7 do orquestrador antigo): `debug_token` com o
 * app informado, nó do número, número dentro da WABA, assinatura do app na WABA e registro na Cloud
 * API (`/register` com PIN de duas etapas, só quando o número ainda não é `CLOUD_API` ou há PIN
 * informado). Falha → nada é gravado, 422 com o campo e o motivo em pt-BR. Segredos nunca saem do
 * servidor nem vão para a auditoria. Auditoria `NumeroWhatsApp`; tempo real `whatsapp-number-updated`.
 */

export const WHATSAPP_NUMBER_AUDIT_ENTITY = "NumeroWhatsApp"
const CLOUD_API_PLATFORM_TYPE = "CLOUD_API"

const iso = (value: Date | null | undefined) => (value ? new Date(value).toISOString() : null)

export function toNumberDto(doc: IWhatsAppNumber): WhatsAppNumberDto {
    const registration = doc.cloudApiRegistration
    return {
        id: String(doc._id),
        wabaId: doc.wabaId,
        phoneNumberId: doc.phoneNumberId,
        appId: doc.appId,
        displayPhoneNumber: doc.displayPhoneNumber,
        verifiedName: doc.verifiedName,
        situacao: doc.situacao,
        situacaoMotivo: doc.situacaoMotivo ?? null,
        qualidade: doc.qualidade ?? null,
        limiteTier: doc.limiteTier ?? null,
        origem: doc.origem,
        accessTokenConfigurado: Boolean(doc.accessToken),
        appSecretConfigurado: Boolean(doc.appSecret),
        cloudApiRegistration: registration
            ? {
                  outcome: registration.outcome,
                  checkedAt: iso(registration.checkedAt) ?? new Date(0).toISOString(),
                  registeredAt: iso(registration.registeredAt),
                  twoStepPinStored: Boolean(doc.twoStepPin),
                  warning: registration.warning ?? null,
              }
            : null,
        confirmacaoLeitura: doc.confirmacaoLeitura ?? "nao_enviar",
        digitando: doc.digitando ?? false,
        verificadoEm: iso(doc.verificadoEm),
        updatedAt: iso(doc.updatedAt) ?? new Date().toISOString(),
    }
}

/** Campos auditáveis (sem segredo: só se estão configurados). */
function auditView(doc: Pick<IWhatsAppNumber, "wabaId" | "phoneNumberId" | "appId" | "displayPhoneNumber" | "situacao" | "origem"> & { twoStepPin?: unknown } | null) {
    if (!doc) return null
    return {
        wabaId: doc.wabaId,
        phoneNumberId: doc.phoneNumberId,
        appId: doc.appId,
        displayPhoneNumber: doc.displayPhoneNumber,
        situacao: doc.situacao,
        origem: doc.origem,
        accessTokenConfigurado: true,
        appSecretConfigurado: true,
        twoStepPinGuardado: Boolean(doc.twoStepPin),
    }
}

async function loadDoc(companyId: string): Promise<IWhatsAppNumber | null> {
    await dbConnect()
    return (await WhatsAppNumber.findOne({ companyId: new Types.ObjectId(companyId) }).lean()) as IWhatsAppNumber | null
}

export async function getCompanyNumber(ctx: CompanyContext): Promise<WhatsAppNumberDto | null> {
    const doc = await loadDoc(ctx.companyId)
    return doc ? toNumberDto(doc) : null
}

function rejectWith(failure: ValidationFailure): never {
    if (failure.field) throw fieldDomainError(422, failure.reason, failure.code, failure.field)
    throw new DomainError(failure.retryable ? 503 : 422, failure.reason, failure.code)
}

const decryptOrNull = (box: EncryptedSecret | null | undefined) => {
    if (!box) return null
    try {
        return decryptSecret(box)
    } catch {
        return null
    }
}

interface PinCandidate {
    value: string
    origin: "informed" | "own" | "other" | "generated"
}

/** PIN conhecido do número: o do próprio cadastro, senão o mais recente de outro cadastro do mesmo número (D3/D5). */
async function knownPin(phoneNumberId: string, own: IWhatsAppNumber | null): Promise<PinCandidate | null> {
    const ownPin = own && own.phoneNumberId === phoneNumberId ? decryptOrNull(own.twoStepPin) : null
    if (ownPin) return { value: ownPin, origin: "own" }
    const others = (await WhatsAppNumber.find({ phoneNumberId, twoStepPin: { $ne: null }, ...(own ? { _id: { $ne: own._id } } : {}) })
        .sort({ updatedAt: -1 })
        .select({ twoStepPin: 1 })
        .lean()) as Array<Pick<IWhatsAppNumber, "twoStepPin">>
    for (const other of others) {
        const value = decryptOrNull(other.twoStepPin)
        if (value) return { value, origin: "other" }
    }
    return null
}

interface RegistrationDecision {
    registration: ICloudApiRegistration
    pin: string | null
    /** PIN aceito agora pela Meta: copiado para todos os cadastros do número (D6). */
    propagate: boolean
}

/** AS-7: registra o número na Cloud API e decide o PIN a guardar. Recusa → lança 422 sem gravar nada. */
async function ensureCloudApiRegistered(input: NumberCredentialsInput, snapshot: NumberSnapshot, informedPin: string | null, own: IWhatsAppNumber | null): Promise<RegistrationDecision> {
    const now = new Date()
    const known = informedPin ? null : await knownPin(input.phoneNumberId, own)
    if (!informedPin && snapshot.platformType === CLOUD_API_PLATFORM_TYPE) {
        return {
            registration: {
                outcome: "already_registered",
                checkedAt: now,
                registeredAt: own?.cloudApiRegistration?.registeredAt ?? null,
                warning: known ? null : "O número já estava registrado na Cloud API fora do Zaturno e o PIN de duas etapas não é conhecido. Informe-o para guardá-lo.",
            },
            pin: known?.value ?? null,
            propagate: false,
        }
    }
    const candidate: PinCandidate = informedPin ? { value: informedPin, origin: "informed" } : (known ?? { value: String(randomInt(0, 1_000_000)).padStart(6, "0"), origin: "generated" })
    const result = await registerPhoneNumber(input.phoneNumberId, input.accessToken, candidate.value)
    if (result === true) {
        return { registration: { outcome: "registered", checkedAt: now, registeredAt: now, warning: null }, pin: candidate.value, propagate: candidate.origin === "informed" || candidate.origin === "generated" }
    }
    // D1: PIN gerado recusado (o número já tem verificação em duas etapas de fora): segue sem PIN, com aviso.
    if (result.code === "TWO_STEP_PIN_MISMATCH" && candidate.origin === "generated") {
        return {
            registration: {
                outcome: "registered_externally",
                checkedAt: now,
                registeredAt: null,
                warning: "O número tem verificação em duas etapas definida fora do Zaturno. Informe o PIN para concluir o registro na Cloud API: até lá, envios e recebimentos podem falhar.",
            },
            pin: null,
            propagate: false,
        }
    }
    rejectWith(result)
}

export async function saveCompanyNumber(ctx: CompanyContext, input: WhatsAppNumberFormData): Promise<WhatsAppNumberDto> {
    if (!ctx.can("settings.whatsapp.edit")) throw new DomainError(403, "Você não tem permissão para alterar o número do WhatsApp")
    if (!isSecretBoxConfigured()) throw new DomainError(409, "Configure INTEGRATIONS_ENCRYPTION_KEY para guardar as credenciais do WhatsApp", "ENCRYPTION_KEY_MISSING")
    const existing = await loadDoc(ctx.companyId)
    const swap = Boolean(existing && (existing.phoneNumberId !== input.phoneNumberId || existing.wabaId !== input.wabaId))
    if (swap && !input.confirmarTroca) throw new DomainError(409, "Confirme a troca do número: os próximos envios sairão do novo número.", "NUMBER_SWAP_CONFIRMATION_REQUIRED")

    const accessToken = input.accessToken || (existing ? decryptOrNull(existing.accessToken) : null)
    if (!accessToken) throw fieldDomainError(422, "Token de acesso: obrigatório", "VALIDATION_ERROR", "accessToken")
    // D7 (AS-5): outro App ID exige o App Secret dele; sem segredo novo, mantém o atual.
    if (existing && existing.appId !== input.appId && !input.appSecret) throw fieldDomainError(422, "App Secret: obrigatório ao trocar o App ID", "VALIDATION_ERROR", "appSecret")
    const appSecret = input.appSecret || (existing ? decryptOrNull(existing.appSecret) : null)
    if (!appSecret) throw fieldDomainError(422, "App Secret: obrigatório", "VALIDATION_ERROR", "appSecret")

    const credentials: NumberCredentialsInput = { wabaId: input.wabaId, phoneNumberId: input.phoneNumberId, accessToken, appId: input.appId, appSecret }
    const token = await checkToken(credentials)
    if (token !== true) rejectWith(token)
    const read = await readNumberSnapshot(credentials)
    if (!read.ok) rejectWith(read)
    const membership = await phoneNumberBelongsToWaba(credentials)
    if (membership !== true) rejectWith(membership)
    const subscription = await subscribeApp(credentials.wabaId, credentials.accessToken)
    if (subscription !== true) rejectWith(subscription)
    const decision = await ensureCloudApiRegistered(credentials, read.snapshot, input.twoStepPin || null, existing)

    const snapshot = read.snapshot
    const userId = new Types.ObjectId(ctx.auth.userId)
    const $set: Record<string, unknown> = {
        wabaId: credentials.wabaId,
        phoneNumberId: credentials.phoneNumberId,
        appId: credentials.appId,
        accessToken: encryptSecret(accessToken),
        appSecret: encryptSecret(appSecret),
        twoStepPin: decision.pin ? encryptSecret(decision.pin) : null,
        displayPhoneNumber: snapshot.displayPhoneNumber,
        verifiedName: snapshot.verifiedName,
        situacao: snapshot.situacao,
        situacaoMotivo: snapshot.situacaoMotivo,
        qualidade: snapshot.qualidade,
        limiteTier: snapshot.limiteTier,
        limiteFonte: snapshot.limiteFonte,
        podeEnviar: snapshot.podeEnviar,
        cloudApiRegistration: decision.registration,
        origem: "manual",
        verificadoEm: new Date(),
        updatedBy: userId,
    }
    const saved = (await WhatsAppNumber.findOneAndUpdate(
        { companyId: new Types.ObjectId(ctx.companyId) },
        { $set, $setOnInsert: { createdBy: userId, confirmacaoLeitura: "nao_enviar", digitando: false } },
        { upsert: true, returnDocument: "after" },
    ).lean()) as IWhatsAppNumber
    if (decision.propagate && decision.pin) {
        await WhatsAppNumber.updateMany({ phoneNumberId: credentials.phoneNumberId, _id: { $ne: saved._id } }, { $set: { twoStepPin: encryptSecret(decision.pin) } })
    }
    invalidateAppSecretIndex()

    await recordAudit({
        companyId: ctx.companyId,
        userId: ctx.auth.userId,
        authId: ctx.auth.authId,
        entidade: WHATSAPP_NUMBER_AUDIT_ENTITY,
        entidadeId: String(saved._id),
        acao: existing ? "ATUALIZAR" : "CRIAR",
        antes: auditView(existing) ?? undefined,
        depois: { ...auditView(saved), troca: swap, cloudApiRegistration: decision.registration.outcome, tokenAlterado: Boolean(input.accessToken), appSecretAlterado: Boolean(input.appSecret) },
    })
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).info({ troca: swap, novo: !existing, registro: decision.registration.outcome }, "[whatsapp] Número salvo")
    await publishCompanyEvent({ companyId: ctx.companyId, filialId: null, event: WHATSAPP_NUMBER_EVENT, payload: { acao: existing ? "atualizado" : "cadastrado" } })
    return toNumberDto(saved)
}

/** Remove o número: o envio volta a "não configurado" e o disparo das campanhas pendentes falha com esse motivo. */
export async function removeCompanyNumber(ctx: CompanyContext): Promise<void> {
    if (!ctx.can("settings.whatsapp.edit")) throw new DomainError(403, "Você não tem permissão para remover o número do WhatsApp")
    const existing = await loadDoc(ctx.companyId)
    if (!existing) throw new DomainError(404, "Nenhum número cadastrado", "NUMBER_NOT_FOUND")
    await WhatsAppNumber.deleteOne({ _id: existing._id, companyId: new Types.ObjectId(ctx.companyId) })
    invalidateAppSecretIndex()
    await recordAudit({
        companyId: ctx.companyId,
        userId: ctx.auth.userId,
        authId: ctx.auth.authId,
        entidade: WHATSAPP_NUMBER_AUDIT_ENTITY,
        entidadeId: String(existing._id),
        acao: "EXCLUIR",
        antes: auditView(existing) ?? undefined,
        depois: undefined,
    })
    const { failPendingCampaignsWithoutNumber } = await import("@/features/campaigns/dispatch/number-removed")
    await failPendingCampaignsWithoutNumber(ctx.companyId)
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).info("[whatsapp] Número removido")
    await publishCompanyEvent({ companyId: ctx.companyId, filialId: null, event: WHATSAPP_NUMBER_EVENT, payload: { acao: "removido" } })
}

/** Relê da Meta o número de exibição, a situação, a qualidade e o limite (sem auditoria: não muda o cadastro). */
export async function refreshCompanyNumber(ctx: CompanyContext): Promise<WhatsAppNumberDto> {
    if (!ctx.can("settings.whatsapp.view")) throw new DomainError(403, "Você não tem permissão para ver o número do WhatsApp")
    const existing = await loadDoc(ctx.companyId)
    if (!existing) throw new DomainError(404, "Nenhum número cadastrado", "NUMBER_NOT_FOUND")
    const accessToken = decryptOrNull(existing.accessToken)
    if (!accessToken) throw new DomainError(409, "O token do número não pôde ser lido: cadastre um token novo", "SECRET_UNREADABLE")
    const read = await readNumberSnapshot({ wabaId: existing.wabaId, phoneNumberId: existing.phoneNumberId, accessToken })
    if (!read.ok) {
        if (read.code === "TOKEN_INVALID") await WhatsAppNumber.updateOne({ _id: existing._id }, { $set: { situacao: "credenciais_invalidas", situacaoMotivo: read.reason } })
        rejectWith(read)
    }
    const { snapshot } = read
    const updated = (await WhatsAppNumber.findOneAndUpdate(
        { _id: existing._id },
        {
            $set: {
                displayPhoneNumber: snapshot.displayPhoneNumber,
                verifiedName: snapshot.verifiedName,
                situacao: snapshot.situacao,
                situacaoMotivo: snapshot.situacaoMotivo,
                qualidade: snapshot.qualidade,
                limiteTier: snapshot.limiteTier,
                limiteFonte: snapshot.limiteFonte,
                podeEnviar: snapshot.podeEnviar,
                verificadoEm: new Date(),
            },
        },
        { returnDocument: "after" },
    ).lean()) as IWhatsAppNumber
    await publishCompanyEvent({ companyId: ctx.companyId, filialId: null, event: WHATSAPP_NUMBER_EVENT, payload: { acao: "atualizado" } })
    return toNumberDto(updated)
}

export async function saveReadReceiptSettings(ctx: CompanyContext, input: ReadReceiptFormData): Promise<WhatsAppNumberDto> {
    if (!ctx.can("settings.whatsapp.edit")) throw new DomainError(403, "Você não tem permissão para alterar a confirmação de leitura")
    const existing = await loadDoc(ctx.companyId)
    if (!existing) throw new DomainError(404, "Cadastre o número antes de configurar a confirmação de leitura", "NUMBER_NOT_FOUND")
    const updated = (await WhatsAppNumber.findOneAndUpdate(
        { _id: existing._id },
        { $set: { confirmacaoLeitura: input.confirmacaoLeitura, digitando: input.digitando, updatedBy: new Types.ObjectId(ctx.auth.userId) } },
        { returnDocument: "after" },
    ).lean()) as IWhatsAppNumber
    await recordAudit({
        companyId: ctx.companyId,
        userId: ctx.auth.userId,
        authId: ctx.auth.authId,
        entidade: WHATSAPP_NUMBER_AUDIT_ENTITY,
        entidadeId: String(existing._id),
        acao: "ATUALIZAR",
        antes: { confirmacaoLeitura: existing.confirmacaoLeitura, digitando: existing.digitando },
        depois: { confirmacaoLeitura: input.confirmacaoLeitura, digitando: input.digitando },
    })
    await publishCompanyEvent({ companyId: ctx.companyId, filialId: null, event: WHATSAPP_NUMBER_EVENT, payload: { acao: "atualizado" } })
    return toNumberDto(updated)
}
