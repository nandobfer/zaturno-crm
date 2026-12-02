import { randomInt } from "crypto"
import { Types, type ClientSession } from "mongoose"
import { dbConnect } from "@/lib/db"
import { recordAudit } from "@/lib/audit/record"
import { decryptSecret, encryptSecret, isSecretBoxConfigured, type EncryptedSecret } from "@/lib/crypto/secretBox"
import { DomainError, fieldDomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { WhatsAppNumber, type ICloudApiRegistration, type ICoexistence, type ICoexistenceSync, type IWhatsAppNumber, type WhatsAppNumberOrigin } from "@/lib/db/models/WhatsAppNumber"
import { COEXISTENCE_SYNC_WINDOW_MS } from "./constants"
import { publishWhatsAppEvent } from "../realtime"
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
import { assertCanAdd, notifyTotalChanged } from "@/features/company-plan/services/plan-limits"
import type { NumberActiveFormData, ReadReceiptFormData, WhatsAppNumberFormData } from "./schemas"
import { numberTitle } from "./title"
import { withNumberPlanSlot } from "./plan-slot"
import type { CoexistenceDto, CoexistenceSyncDto, WhatsAppNumberDto, WhatsAppNumberOptionDto } from "./types"
import type { WhatsAppChannel } from "./channel"
import { listSendingOptions } from "./directory"

/**
 * Números de WhatsApp da empresa (Configurações › WhatsApp, ZC-37). A empresa cadastra vários números,
 * cada um com o interruptor "Ativo" (`settings.whatsapp.select`); todos os ativos recebem, e o número de
 * cada envio vem da conversa, da campanha ou da configuração do envio. O mesmo número pode estar em
 * várias empresas (único por empresa), cada uma com o próprio cadastro. Números ativos contam no limite
 * `numeros_whatsapp` do plano.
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

function toSyncDto(sync: ICoexistenceSync | null | undefined): CoexistenceSyncDto | null {
    if (!sync) return null
    return { situacao: sync.situacao, motivo: sync.motivo ?? null, progresso: typeof sync.progresso === "number" ? sync.progresso : null, atualizadoEm: iso(sync.atualizadoEm) ?? new Date(0).toISOString() }
}

/** Coexistência como a tela vê: situação das sincronizações e se ainda dá para pedir de novo (24 h). */
export function toCoexistenceDto(coexistence: ICoexistence | null | undefined, now = new Date()): CoexistenceDto | null {
    if (!coexistence?.conectadoEm) return null
    const conectadoEm = new Date(coexistence.conectadoEm)
    return {
        conectadoEm: conectadoEm.toISOString(),
        podeSincronizar: now.getTime() - conectadoEm.getTime() < COEXISTENCE_SYNC_WINDOW_MS,
        contatos: toSyncDto(coexistence.contatos),
        historico: toSyncDto(coexistence.historico),
    }
}

export function toNumberDto(doc: IWhatsAppNumber): WhatsAppNumberDto {
    const registration = doc.cloudApiRegistration
    return {
        id: String(doc._id),
        titulo: numberTitle(doc),
        rotulo: doc.rotulo ?? null,
        ativo: doc.ativo !== false,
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
        coexistencia: toCoexistenceDto(doc.coexistencia),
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

export function toNumberOption(doc: IWhatsAppNumber): WhatsAppNumberOptionDto {
    return {
        id: String(doc._id),
        titulo: numberTitle(doc),
        verifiedName: doc.verifiedName,
        displayPhoneNumber: doc.displayPhoneNumber,
        wabaId: doc.wabaId,
        situacao: doc.situacao,
        ativo: doc.ativo !== false,
        canal: "meta",
        conexao: null,
        selecionavel: doc.ativo !== false,
    }
}

/** Campos auditáveis (sem segredo: só se estão configurados). */
function auditView(
    doc: (Pick<IWhatsAppNumber, "wabaId" | "phoneNumberId" | "appId" | "displayPhoneNumber" | "situacao" | "origem"> & { rotulo?: string | null; ativo?: boolean; accessToken?: unknown; appSecret?: unknown; twoStepPin?: unknown }) | null,
) {
    if (!doc) return null
    return {
        rotulo: doc.rotulo ?? null,
        ativo: doc.ativo !== false,
        wabaId: doc.wabaId,
        phoneNumberId: doc.phoneNumberId,
        appId: doc.appId,
        displayPhoneNumber: doc.displayPhoneNumber,
        situacao: doc.situacao,
        origem: doc.origem,
        accessTokenConfigurado: Boolean(doc.accessToken),
        appSecretConfigurado: Boolean(doc.appSecret),
        twoStepPinGuardado: Boolean(doc.twoStepPin),
    }
}

const NUMBER_NOT_FOUND = () => new DomainError(404, "Número não encontrado", "NUMBER_NOT_FOUND")

/** Número da empresa pelo id (de outra empresa ou inexistente = 404 genérico). */
async function loadDoc(companyId: string, numberId: string): Promise<IWhatsAppNumber> {
    if (!Types.ObjectId.isValid(numberId)) throw NUMBER_NOT_FOUND()
    await dbConnect()
    const doc = (await WhatsAppNumber.findOne({ _id: new Types.ObjectId(numberId), companyId: new Types.ObjectId(companyId) }).lean()) as IWhatsAppNumber | null
    if (!doc) throw NUMBER_NOT_FOUND()
    return doc
}

/** Ativos primeiro; dentro de cada grupo, do mais antigo para o mais novo. */
export function orderedNumbers<T extends { ativo?: boolean; createdAt?: Date | string | null }>(numbers: readonly T[]): T[] {
    const time = (value: Date | string | null | undefined) => (value ? new Date(value).getTime() : 0)
    return [...numbers].sort((a, b) => Number(b.ativo !== false) - Number(a.ativo !== false) || time(a.createdAt) - time(b.createdAt))
}

async function companyDocs(companyId: string): Promise<IWhatsAppNumber[]> {
    await dbConnect()
    return (await WhatsAppNumber.find({ companyId: new Types.ObjectId(companyId) }).lean()) as IWhatsAppNumber[]
}

export async function listCompanyNumbers(ctx: CompanyContext): Promise<WhatsAppNumberDto[]> {
    return orderedNumbers(await companyDocs(ctx.companyId)).map(toNumberDto)
}

export async function getCompanyNumber(ctx: CompanyContext, numberId: string): Promise<WhatsAppNumberDto> {
    return toNumberDto(await loadDoc(ctx.companyId, numberId))
}

/**
 * Opções para escolher o número de envio (só ativos, por padrão). Sem permissão própria: quem escolhe já passou pela da
 * tela. ZC-47: números da Meta e instâncias de WhatsApp Web, pelo diretório; `canais` filtra (campanhas: só a Meta).
 */
export async function listNumberOptions(companyId: string, options: { includeInactive?: boolean; canais?: readonly WhatsAppChannel[] } = {}): Promise<WhatsAppNumberOptionDto[]> {
    return listSendingOptions(companyId, options)
}

function rejectWith(failure: ValidationFailure): never {
    if (failure.field) throw fieldDomainError(422, failure.reason, failure.code, failure.field)
    throw new DomainError(failure.retryable ? 503 : 422, failure.reason, failure.code)
}

export const decryptOrNull = (box: EncryptedSecret | null | undefined) => {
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

export interface RegistrationDecision {
    registration: ICloudApiRegistration
    pin: string | null
    /** PIN aceito agora pela Meta: copiado para todos os cadastros do número (D6). */
    propagate: boolean
}

/** AS-7: registra o número na Cloud API e decide o PIN a guardar. Recusa → lança 422 sem gravar nada. */
export async function ensureCloudApiRegistered(input: NumberCredentialsInput, snapshot: NumberSnapshot, informedPin: string | null, own: IWhatsAppNumber | null): Promise<RegistrationDecision> {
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

export const sameNumberRegistered = () => fieldDomainError(409, "Este número já está cadastrado na empresa.", "NUMBER_ALREADY_REGISTERED", "phoneNumberId")

/** Cadastra um número novo (ativo): conta no limite `numeros_whatsapp` do plano. */
export async function createCompanyNumber(ctx: CompanyContext, input: WhatsAppNumberFormData): Promise<WhatsAppNumberDto> {
    if (!ctx.can("settings.whatsapp.edit")) throw new DomainError(403, "Você não tem permissão para cadastrar números de WhatsApp")
    await dbConnect()
    const duplicate = await WhatsAppNumber.exists({ companyId: new Types.ObjectId(ctx.companyId), phoneNumberId: input.phoneNumberId })
    if (duplicate) throw sameNumberRegistered()
    await assertCanAdd(ctx.companyId, "numeros_whatsapp")
    return saveNumber(ctx, input, null)
}

/** Altera credenciais, PIN e rótulo de um número. WABA e Phone ID ficam travados (outro número = cadastro novo). */
export async function updateCompanyNumber(ctx: CompanyContext, numberId: string, input: WhatsAppNumberFormData): Promise<WhatsAppNumberDto> {
    if (!ctx.can("settings.whatsapp.edit")) throw new DomainError(403, "Você não tem permissão para alterar números de WhatsApp")
    const existing = await loadDoc(ctx.companyId, numberId)
    if (existing.phoneNumberId !== input.phoneNumberId) {
        throw fieldDomainError(422, "Identificador do número: não muda na alteração. Para usar outro número, cadastre-o.", "VALIDATION_ERROR", "phoneNumberId")
    }
    if (existing.wabaId !== input.wabaId) throw fieldDomainError(422, "Identificador da WABA: não muda na alteração. Para usar outro número, cadastre-o.", "VALIDATION_ERROR", "wabaId")
    return saveNumber(ctx, input, existing)
}

async function saveNumber(ctx: CompanyContext, input: WhatsAppNumberFormData, existing: IWhatsAppNumber | null): Promise<WhatsAppNumberDto> {
    if (!isSecretBoxConfigured()) throw new DomainError(409, "Configure INTEGRATIONS_ENCRYPTION_KEY para guardar as credenciais do WhatsApp", "ENCRYPTION_KEY_MISSING")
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
    return persistValidatedNumber(ctx, {
        credentials,
        snapshot: read.snapshot,
        decision,
        rotulo: input.rotulo || null,
        origem: "manual",
        existing,
        auditExtra: { tokenAlterado: Boolean(input.accessToken), appSecretAlterado: Boolean(input.appSecret) },
    })
}

export interface PersistNumberInput {
    credentials: NumberCredentialsInput
    snapshot: NumberSnapshot
    decision: RegistrationDecision
    rotulo: string | null
    /** Origem do cadastro novo; na alteração a origem gravada é mantida. */
    origem: WhatsAppNumberOrigin
    existing: IWhatsAppNumber | null
    /** Campos extras da auditoria (nunca segredo). */
    auditExtra?: Record<string, unknown>
    /** Campos extras gravados no número (ex.: `coexistencia` do Cadastro incorporado). */
    extraSet?: Record<string, unknown>
}

/**
 * Grava um número JÁ validado na Meta (cadastro manual e Cadastro incorporado, ZC-81): vaga do plano em transação,
 * segredos cifrados, PIN copiado para os outros cadastros do número, índice de App Secrets, auditoria sem segredos,
 * tempo real e, no primeiro número da empresa, o vínculo do que estava sem número.
 */
export async function persistValidatedNumber(ctx: CompanyContext, input: PersistNumberInput): Promise<WhatsAppNumberDto> {
    const { credentials, snapshot, decision, existing } = input
    const userId = new Types.ObjectId(ctx.auth.userId)
    const $set: Record<string, unknown> = {
        wabaId: credentials.wabaId,
        phoneNumberId: credentials.phoneNumberId,
        rotulo: input.rotulo,
        appId: credentials.appId,
        accessToken: encryptSecret(credentials.accessToken),
        appSecret: encryptSecret(credentials.appSecret),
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
        origem: existing?.origem ?? input.origem,
        verificadoEm: new Date(),
        updatedBy: userId,
        ...input.extraSet,
    }
    let saved: IWhatsAppNumber
    if (existing) {
        saved = (await WhatsAppNumber.findOneAndUpdate({ _id: existing._id, companyId: new Types.ObjectId(ctx.companyId) }, { $set }, { returnDocument: "after" }).lean()) as IWhatsAppNumber
        if (!saved) throw NUMBER_NOT_FOUND()
    } else {
        try {
            const [created] = await withNumberPlanSlot(ctx.companyId, (session) => WhatsAppNumber.create([{ ...$set, companyId: new Types.ObjectId(ctx.companyId), ativo: true, createdBy: userId, confirmacaoLeitura: "nao_enviar", digitando: false }], { session }))
            saved = created!.toObject() as IWhatsAppNumber
        } catch (error) {
            // Corrida: o mesmo número cadastrado ao mesmo tempo (índice único por empresa + Phone ID).
            if ((error as { code?: number })?.code === 11000) throw sameNumberRegistered()
            throw error
        }
    }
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
        depois: { ...auditView(saved), cloudApiRegistration: decision.registration.outcome, ...input.auditExtra },
    })
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).info({ numberId: String(saved._id), novo: !existing, registro: decision.registration.outcome, origem: saved.origem }, "[whatsapp] Número salvo")
    await publishWhatsAppEvent(ctx.companyId, WHATSAPP_NUMBER_EVENT, { numberId: String(saved._id), acao: existing ? "atualizado" : "cadastrado" })
    if (!existing) {
        notifyTotalChanged(ctx.companyId, "numeros_whatsapp")
        // Primeiro número da empresa: as conversas e configurações antigas sem número passam a usar este.
        if ((await WhatsAppNumber.countDocuments({ companyId: saved.companyId })) === 1) {
            const { linkUnassignedToNumber } = await import("./link-number")
            await linkUnassignedToNumber(saved.companyId, saved._id)
        }
    }
    return toNumberDto(saved)
}

/**
 * Interruptor "Ativo" (`settings.whatsapp.select`). Desativado não envia nem recebe: os pendentes das campanhas
 * dele falham e as conversas dele ficam sem resposta. Ativar conta no limite do plano; nada do que falhou volta.
 */
export async function setCompanyNumberActive(ctx: CompanyContext, numberId: string, input: NumberActiveFormData): Promise<WhatsAppNumberDto> {
    if (!ctx.can("settings.whatsapp.select")) throw new DomainError(403, "Você não tem permissão para ativar ou desativar números de WhatsApp")
    const existing = await loadDoc(ctx.companyId, numberId)
    const atual = existing.ativo !== false
    if (atual === input.ativo) return toNumberDto(existing)
    const write = async (session?: ClientSession) => (await WhatsAppNumber.findOneAndUpdate(
        { _id: existing._id, companyId: new Types.ObjectId(ctx.companyId), ativo: input.ativo ? false : { $ne: false } },
        { $set: { ativo: input.ativo, updatedBy: new Types.ObjectId(ctx.auth.userId) } },
        { returnDocument: "after", session },
    ).lean()) as IWhatsAppNumber | null
    const updated = input.ativo ? await withNumberPlanSlot(ctx.companyId, write) : await write()
    if (!updated) return toNumberDto(await loadDoc(ctx.companyId, numberId))
    invalidateAppSecretIndex()
    await recordAudit({
        companyId: ctx.companyId,
        userId: ctx.auth.userId,
        authId: ctx.auth.authId,
        entidade: WHATSAPP_NUMBER_AUDIT_ENTITY,
        entidadeId: String(existing._id),
        acao: "ATUALIZAR",
        antes: { ativo: atual },
        depois: { ativo: input.ativo },
    })
    if (!input.ativo) {
        const { failPendingCampaignsOfNumber } = await import("@/features/campaigns/dispatch/number-removed")
        await failPendingCampaignsOfNumber(ctx.companyId, String(existing._id), "desativado")
    }
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).info({ numberId, ativo: input.ativo }, "[whatsapp] Número ativado/desativado")
    await publishWhatsAppEvent(ctx.companyId, WHATSAPP_NUMBER_EVENT, { numberId, acao: input.ativo ? "ativado" : "desativado" })
    notifyTotalChanged(ctx.companyId, "numeros_whatsapp")
    return toNumberDto(updated)
}

/** Remove um número: as campanhas pendentes dele falham e as conversas dele ficam com "Número removido". */
export async function removeCompanyNumber(ctx: CompanyContext, numberId: string): Promise<void> {
    if (!ctx.can("settings.whatsapp.edit")) throw new DomainError(403, "Você não tem permissão para remover números de WhatsApp")
    const existing = await loadDoc(ctx.companyId, numberId)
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
    const { failPendingCampaignsOfNumber } = await import("@/features/campaigns/dispatch/number-removed")
    await failPendingCampaignsOfNumber(ctx.companyId, String(existing._id), "removido")
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).info({ numberId }, "[whatsapp] Número removido")
    await publishWhatsAppEvent(ctx.companyId, WHATSAPP_NUMBER_EVENT, { numberId, acao: "removido" })
    notifyTotalChanged(ctx.companyId, "numeros_whatsapp")
}

/** Relê da Meta o número de exibição, a situação, a qualidade e o limite (sem auditoria: não muda o cadastro). */
export async function refreshCompanyNumber(ctx: CompanyContext, numberId: string): Promise<WhatsAppNumberDto> {
    if (!ctx.can("settings.whatsapp.view")) throw new DomainError(403, "Você não tem permissão para ver os números de WhatsApp")
    const existing = await loadDoc(ctx.companyId, numberId)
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
    await publishWhatsAppEvent(ctx.companyId, WHATSAPP_NUMBER_EVENT, { numberId, acao: "atualizado" })
    return toNumberDto(updated)
}

export async function saveReadReceiptSettings(ctx: CompanyContext, numberId: string, input: ReadReceiptFormData): Promise<WhatsAppNumberDto> {
    if (!ctx.can("settings.whatsapp.edit")) throw new DomainError(403, "Você não tem permissão para alterar a confirmação de leitura")
    const existing = await loadDoc(ctx.companyId, numberId)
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
    await publishWhatsAppEvent(ctx.companyId, WHATSAPP_NUMBER_EVENT, { numberId, acao: "atualizado" })
    return toNumberDto(updated)
}
