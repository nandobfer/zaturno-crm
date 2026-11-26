import { randomBytes } from "crypto"
import { Types, type ClientSession } from "mongoose"
import { dbConnect } from "@/lib/db"
import { recordAudit } from "@/lib/audit/record"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { decryptSecret, encryptSecret, isSecretBoxConfigured } from "@/lib/crypto/secretBox"
import { appBaseUrl } from "@/lib/http/app-base-url"
import { getIntegrationConfig } from "@/lib/integrations/config"
import { loggerFor } from "@/lib/logger"
import { User } from "@/lib/db/models/User"
import { WhatsAppNumber } from "@/lib/db/models/WhatsAppNumber"
import { WhatsAppWebInstance, type IWhatsAppWebInstance } from "@/lib/db/models/WhatsAppWebInstance"
import { assertCanAdd, getTotalFeatureUsage, notifyTotalChanged } from "@/features/company-plan/services/plan-limits"
import { withTotalPlanSlot } from "@/features/company-plan/services/plan-slot"
import { WHATSAPP_NUMBER_EVENT } from "../../constants"
import { publishWhatsAppEvent } from "../../realtime"
import {
    connectionStateOf,
    EVOLUTION_INTEGRATION_ID,
    EVOLUTION_QR_LIMIT,
    EVOLUTION_QR_TTL_MS,
    EVOLUTION_WEBHOOK_EVENTS,
    instanceTitle,
    jidNumber,
    WHATSAPP_WEB_AUDIT_ENTITY,
    WHATSAPP_WEB_INSTANCE_EVENT,
    WHATSAPP_WEB_INSTANCE_NOT_FOUND,
    WHATSAPP_WEB_INSTANCE_SETTINGS,
    WHATSAPP_WEB_PLAN_LOCKS,
    WHATSAPP_WEB_WEBHOOK_PATH,
    WHATSAPP_WEB_WEBHOOK_SECRET_HEADER,
    type WhatsAppWebUpdateType,
} from "../constants"
import { samePhone } from "../phone"
import type { ConnectInstanceInput, CreateInstanceInput, PhoneReplyInput } from "../schemas"
import type { CreateWhatsAppWebInstanceResult, WhatsAppWebInstanceDto, WhatsAppWebInstancesDto } from "../types"
import { filledProfileFields, type ConnectionUpdate } from "../webhook-parse"
import type { ReadReceiptFormData } from "../../numbers/schemas"
import { evolution, EvolutionError, evolutionTarget, toDomainError } from "./client"
import { isWhatsAppWebAvailable } from "./availability"

/**
 * Instâncias de WhatsApp Web da empresa (ZC-47), adaptado do `server/instances.ts` do Opex para várias instâncias por
 * empresa. Todas as operações filtram pelo `companyId` resolvido no slug; permissões como as dos números da Meta (R3):
 * `settings.whatsapp.view` vê, `settings.whatsapp.select` ativa/desativa, `settings.whatsapp.edit` faz o resto.
 * O webhook é registrado automaticamente na criação (e de novo a cada conexão), com segredo próprio da instância.
 * Toda mutação é auditada (`InstanciaWhatsAppWeb`, sem segredo), vai ao log com a empresa e publica
 * `whatsapp-web-instance-updated` no canal da empresa.
 */

const log = (companyId: string, userId?: string) => loggerFor({ companyId, ...(userId ? { userId } : {}) })
const oid = (id: string) => new Types.ObjectId(id)

const NOT_FOUND = () => new DomainError(404, "Instância não encontrada", WHATSAPP_WEB_INSTANCE_NOT_FOUND)

function requirePermission(ctx: CompanyContext, key: "settings.whatsapp.view" | "settings.whatsapp.edit" | "settings.whatsapp.select", message: string): void {
    if (!ctx.can(key)) throw new DomainError(403, message)
}

/** Instância da empresa (não removida); de outra empresa, removida ou inexistente = 404. */
export async function loadInstance(companyId: string, instanceId: string): Promise<IWhatsAppWebInstance> {
    if (!Types.ObjectId.isValid(instanceId) || !Types.ObjectId.isValid(companyId)) throw NOT_FOUND()
    await dbConnect()
    const doc = (await WhatsAppWebInstance.findOne({ _id: oid(instanceId), companyId: oid(companyId), removidaEm: null }).lean()) as IWhatsAppWebInstance | null
    if (!doc) throw NOT_FOUND()
    return doc
}

async function reload(doc: Pick<IWhatsAppWebInstance, "_id">): Promise<IWhatsAppWebInstance> {
    return (await WhatsAppWebInstance.findById(doc._id).lean()) as IWhatsAppWebInstance
}

export async function patchInstance(instanceId: Types.ObjectId | string, $set: Partial<Omit<IWhatsAppWebInstance, "_id" | "companyId">>): Promise<void> {
    await dbConnect()
    await WhatsAppWebInstance.updateOne({ _id: typeof instanceId === "string" ? oid(instanceId) : instanceId }, { $set })
}

export async function publishInstance(companyId: string, instanceId: string, tipo: WhatsAppWebUpdateType, numbersChanged = false): Promise<void> {
    await publishWhatsAppEvent(companyId, WHATSAPP_WEB_INSTANCE_EVENT, { instanceId, tipo })
    // Os seletores de número e o Atendimento também mostram a instância (estado e rótulo).
    if (numbersChanged) await publishWhatsAppEvent(companyId, WHATSAPP_NUMBER_EVENT, { numberId: instanceId, acao: "atualizado" })
}

async function creatorNames(docs: readonly IWhatsAppWebInstance[]): Promise<Map<string, string>> {
    const ids = [...new Set(docs.map((doc) => (doc.createdBy ? String(doc.createdBy) : null)).filter((id): id is string => Boolean(id)))]
    if (!ids.length) return new Map()
    const users = (await User.find({ _id: { $in: ids.map(oid) } }).select({ nome: 1 }).lean()) as Array<{ _id: Types.ObjectId; nome?: string }>
    return new Map(users.map((user) => [String(user._id), user.nome ?? ""]))
}

export function toInstanceDto(doc: IWhatsAppWebInstance, names: Map<string, string> = new Map(), indisponivel = false): WhatsAppWebInstanceDto {
    const state = connectionStateOf(doc.state)
    const qr = state === "waiting" && doc.qr ? doc.qr : null
    return {
        id: String(doc._id),
        rotulo: doc.rotulo,
        titulo: instanceTitle(doc),
        ativo: doc.ativo !== false,
        state,
        profile: state === "connected" && (doc.numero || doc.profileName) ? { name: doc.profileName ?? null, number: doc.numero ?? null, pictureUrl: doc.profilePictureUrl ?? null } : null,
        numero: doc.numero ?? null,
        qr: qr
            ? {
                  mode: qr.mode,
                  base64: qr.base64,
                  pairingCode: qr.pairingCode,
                  count: qr.count,
                  limit: EVOLUTION_QR_LIMIT,
                  generatedAt: new Date(qr.generatedAt).toISOString(),
                  expiresAt: new Date(new Date(qr.generatedAt).getTime() + EVOLUTION_QR_TTL_MS).toISOString(),
              }
            : null,
        qrLimitReached: doc.qrLimitReached === true && state === "disconnected",
        conflito: state === "connected" ? null : (doc.conflito?.motivo ?? null),
        webhook: { registrado: Boolean(doc.webhookRegisteredAt) && !doc.webhookError, erro: doc.webhookError ? "Não foi possível registrar o recebimento de mensagens desta instância." : null },
        confirmacaoLeitura: doc.confirmacaoLeitura ?? "nao_enviar",
        digitando: doc.digitando ?? false,
        respostaCelular: { modo: doc.respostaCelular?.modo ?? "passar_vendedor", minutos: doc.respostaCelular?.minutos ?? 30 },
        criaLeads: doc.criaLeads !== false,
        criadaEm: new Date(doc.createdAt).toISOString(),
        criadaPor: doc.createdBy ? (names.get(String(doc.createdBy)) ?? null) : null,
        indisponivel,
    }
}

/** Ativas primeiro; dentro de cada grupo, da mais antiga para a mais nova. */
function ordered(docs: IWhatsAppWebInstance[]): IWhatsAppWebInstance[] {
    return [...docs].sort((a, b) => Number(b.ativo !== false) - Number(a.ativo !== false) || new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
}

export async function listCompanyInstances(companyId: string): Promise<IWhatsAppWebInstance[]> {
    if (!Types.ObjectId.isValid(companyId)) return []
    await dbConnect()
    return ordered((await WhatsAppWebInstance.find({ companyId: oid(companyId), removidaEm: null }).lean()) as IWhatsAppWebInstance[])
}

/** Lista da aba WhatsApp Web: nunca falha por causa do servidor (as instâncias guardadas continuam visíveis). */
export async function listInstances(ctx: CompanyContext): Promise<WhatsAppWebInstancesDto> {
    requirePermission(ctx, "settings.whatsapp.view", "Você não tem permissão para ver o WhatsApp da empresa")
    const [docs, disponivel, uso] = await Promise.all([listCompanyInstances(ctx.companyId), isWhatsAppWebAvailable(), getTotalFeatureUsage(ctx.companyId, "instancias_whatsapp_web")])
    const names = await creatorNames(docs)
    return { instances: docs.map((doc) => toInstanceDto(doc, names)), disponivel, uso }
}

/** Endereço do webhook da instância: `{webhookBaseUrl || URL base do app}/api/webhooks/whatsapp-web/{id}`. */
export async function instanceWebhookUrl(instanceId: string, requestOrigin: string): Promise<string> {
    const config = await getIntegrationConfig(EVOLUTION_INTEGRATION_ID)
    const base = config.webhookBaseUrl?.trim().replace(/\/+$/, "") || appBaseUrl(requestOrigin)
    return `${base}${WHATSAPP_WEB_WEBHOOK_PATH}/${instanceId}`
}

/**
 * Registra o webhook na instância (`/webhook/set`), com o segredo da instância no header. Falha não lança: fica em
 * `webhookError` (a tela mostra com "Tentar novamente") e no log.
 */
export async function registerInstanceWebhook(doc: IWhatsAppWebInstance, requestOrigin: string): Promise<{ ok: boolean; erro: string | null }> {
    const companyId = String(doc.companyId)
    try {
        if (!doc.webhookSecret) throw new Error("Instância sem segredo do webhook")
        const secret = decryptSecret(doc.webhookSecret)
        const url = await instanceWebhookUrl(String(doc._id), requestOrigin)
        await evolution.setWebhook(doc.evolutionName, { url, events: EVOLUTION_WEBHOOK_EVENTS, headers: { [WHATSAPP_WEB_WEBHOOK_SECRET_HEADER]: secret } })
        await patchInstance(doc._id, { webhookRegisteredAt: new Date(), webhookError: null })
        log(companyId).info({ instanceId: String(doc._id) }, "[whatsapp-web] Webhook registrado na instância")
        await publishInstance(companyId, String(doc._id), "webhook")
        return { ok: true, erro: null }
    } catch (error) {
        const code = error instanceof EvolutionError ? error.code : "INTERNAL"
        log(companyId).warn({ instanceId: String(doc._id), code, err: error instanceof Error ? error.message : String(error) }, "[whatsapp-web] Webhook não registrado")
        await patchInstance(doc._id, { webhookError: code })
        await publishInstance(companyId, String(doc._id), "webhook")
        return { ok: false, erro: "Não foi possível registrar o recebimento de mensagens desta instância." }
    }
}

const auditBase = (ctx: CompanyContext, doc: Pick<IWhatsAppWebInstance, "_id">) => ({
    companyId: ctx.companyId,
    userId: ctx.auth.userId,
    authId: ctx.auth.authId,
    entidade: WHATSAPP_WEB_AUDIT_ENTITY,
    entidadeId: String(doc._id),
})

async function requireAvailable(companyId: string): Promise<void> {
    try {
        await evolutionTarget()
    } catch (error) {
        toDomainError(error, { companyId, action: "configuração" })
    }
}

/**
 * Cria a instância: confere o limite do plano (trava por empresa, inclusive em criações simultâneas), cria na
 * Evolution com a configuração fixa e registra o webhook. Falha na Evolution desfaz a instância (503 neutro); falha
 * só no webhook mantém a instância e devolve o erro para "Tentar novamente".
 */
export async function createInstance(ctx: CompanyContext, input: CreateInstanceInput, requestOrigin: string): Promise<CreateWhatsAppWebInstanceResult> {
    requirePermission(ctx, "settings.whatsapp.edit", "Você não tem permissão para criar instâncias de WhatsApp Web")
    if (!isSecretBoxConfigured()) throw new DomainError(409, "A chave de criptografia das integrações não está configurada. Fale com o suporte.", "ENCRYPTION_KEY_MISSING")
    await assertCanAdd(ctx.companyId, "instancias_whatsapp_web")
    await requireAvailable(ctx.companyId)
    await dbConnect()
    const _id = new Types.ObjectId()
    const userId = Types.ObjectId.isValid(ctx.auth.userId) ? oid(ctx.auth.userId) : null
    const [created] = await withTotalPlanSlot(ctx.companyId, "instancias_whatsapp_web", WHATSAPP_WEB_PLAN_LOCKS, (session: ClientSession) =>
        WhatsAppWebInstance.create(
            [
                {
                    _id,
                    companyId: oid(ctx.companyId),
                    rotulo: input.rotulo,
                    evolutionName: `zt_${String(_id)}`,
                    ativo: true,
                    webhookSecret: encryptSecret(randomBytes(32).toString("base64url")),
                    state: "close",
                    createdBy: userId,
                    updatedBy: userId,
                },
            ],
            { session },
        ),
    )
    const doc = created!.toObject() as IWhatsAppWebInstance
    try {
        await evolution.createInstance(doc.evolutionName, WHATSAPP_WEB_INSTANCE_SETTINGS)
    } catch (error) {
        await WhatsAppWebInstance.deleteOne({ _id: doc._id })
        notifyTotalChanged(ctx.companyId, "instancias_whatsapp_web")
        toDomainError(error, { companyId: ctx.companyId, action: "criar instância" })
    }
    // A criação já leva a configuração; o `settings/set` garante nas versões que ignoram os campos da criação.
    await evolution.setSettings(doc.evolutionName, WHATSAPP_WEB_INSTANCE_SETTINGS).catch((error: unknown) =>
        log(ctx.companyId).warn({ instanceId: String(doc._id), code: error instanceof EvolutionError ? error.code : "UNKNOWN" }, "[whatsapp-web] Configuração fixa não regravada"),
    )
    const webhook = await registerInstanceWebhook(doc, requestOrigin)
    await recordAudit({ ...auditBase(ctx, doc), acao: "CRIAR", depois: { rotulo: doc.rotulo, ativo: true, webhookRegistrado: webhook.ok } })
    log(ctx.companyId, ctx.auth.userId).info({ instanceId: String(doc._id), webhook: webhook.ok }, "[whatsapp-web] Instância criada")
    await publishInstance(ctx.companyId, String(doc._id), "instancias", true)
    notifyTotalChanged(ctx.companyId, "instancias_whatsapp_web")
    const fresh = await reload(doc)
    return { instance: toInstanceDto(fresh, await creatorNames([fresh])), webhook }
}

/** Nova tentativa de registrar o webhook (botão "Tentar novamente"). */
export async function retryInstanceWebhook(ctx: CompanyContext, instanceId: string, requestOrigin: string): Promise<CreateWhatsAppWebInstanceResult> {
    requirePermission(ctx, "settings.whatsapp.edit", "Você não tem permissão para alterar instâncias de WhatsApp Web")
    const doc = await loadInstance(ctx.companyId, instanceId)
    await requireAvailable(ctx.companyId)
    const webhook = await registerInstanceWebhook(doc, requestOrigin)
    await recordAudit({ ...auditBase(ctx, doc), acao: "ATUALIZAR", antes: { webhookRegistrado: Boolean(doc.webhookRegisteredAt) && !doc.webhookError }, depois: { webhookRegistrado: webhook.ok } })
    const fresh = await reload(doc)
    return { instance: toInstanceDto(fresh, await creatorNames([fresh])), webhook }
}

/**
 * Celular conectado repetido: o mesmo número em outra instância da empresa ou cadastrado na Meta da empresa. A
 * conexão nova é desfeita (logout) e o motivo fica em `conflito`.
 */
export async function duplicateNumberReason(doc: IWhatsAppWebInstance, numero: string): Promise<string | null> {
    const others = (await WhatsAppWebInstance.find({ companyId: doc.companyId, removidaEm: null, _id: { $ne: doc._id }, numero: { $ne: null } }).select({ rotulo: 1, numero: 1 }).lean()) as Array<Pick<IWhatsAppWebInstance, "rotulo" | "numero">>
    const other = others.find((row) => samePhone(row.numero, numero))
    if (other) return `Este celular já está conectado na instância «${other.rotulo}» da empresa.`
    const metas = (await WhatsAppNumber.find({ companyId: doc.companyId }).select({ displayPhoneNumber: 1 }).lean()) as Array<{ displayPhoneNumber?: string | null }>
    if (metas.some((row) => samePhone(row.displayPhoneNumber, numero))) return "Este número já está cadastrado na Meta API desta empresa."
    return null
}

/**
 * Aplica um `CONNECTION_UPDATE` (do webhook ou da consulta ao vivo): estado, perfil e QR. Conectada com número
 * repetido → desconecta e grava o conflito. Devolve se a instância ficou conectada.
 */
export async function applyConnectionUpdate(doc: IWhatsAppWebInstance, update: ConnectionUpdate): Promise<void> {
    const companyId = String(doc.companyId)
    const numero = update.ownerJid ? jidNumber(update.ownerJid) : doc.numero
    if (update.state === "open" && numero) {
        const conflito = await duplicateNumberReason(doc, numero)
        if (conflito) {
            await evolution.logout(doc.evolutionName).catch(() => undefined)
            await patchInstance(doc._id, { state: "close", qr: null, conflito: { motivo: conflito, em: new Date() }, ownerJid: null, numero: null, profileName: null, profilePictureUrl: null })
            log(companyId).warn({ instanceId: String(doc._id) }, "[whatsapp-web] Celular repetido: conexão desfeita")
            await publishInstance(companyId, String(doc._id), "conexao", true)
            return
        }
    }
    await patchInstance(doc._id, {
        state: update.state,
        ...(update.state === "open"
            ? {
                  qr: null,
                  qrLimitReached: false,
                  conflito: null,
                  ...filledProfileFields({ ownerJid: update.ownerJid, profileName: update.profileName, profilePictureUrl: update.profilePictureUrl }),
                  ...(numero ? { numero } : {}),
              }
            : {}),
        ...(update.state === "refused" ? { qr: null, qrLimitReached: true } : {}),
    })
    if (update.state === "open") await refreshOwnerProfile(await reload(doc))
    await publishInstance(companyId, String(doc._id), "conexao", true)
}

/** De quanto em quanto tempo o perfil conectado é relido pelo `fetchProfile`. */
const PROFILE_REFRESH_MS = 10 * 60_000

async function refreshOwnerProfile(doc: IWhatsAppWebInstance): Promise<void> {
    if (!doc.numero) return
    if (doc.profileFetchedAt && Date.now() - new Date(doc.profileFetchedAt).getTime() < PROFILE_REFRESH_MS && doc.profileName) return
    const patch: Partial<IWhatsAppWebInstance> = { profileFetchedAt: new Date() }
    try {
        const profile = await evolution.fetchProfile(doc.evolutionName, doc.numero)
        Object.assign(patch, filledProfileFields({ profileName: profile.name, profilePictureUrl: profile.picture }))
    } catch (error) {
        log(String(doc.companyId)).warn({ instanceId: String(doc._id), code: error instanceof EvolutionError ? error.code : "UNKNOWN" }, "[whatsapp-web] Perfil conectado não lido")
    }
    await patchInstance(doc._id, patch)
}

/** Estado ao vivo: consulta a Evolution (estado + perfil) e junta com o QR guardado. Falha → último estado conhecido. */
export async function getInstanceLive(ctx: CompanyContext, instanceId: string): Promise<WhatsAppWebInstanceDto> {
    requirePermission(ctx, "settings.whatsapp.view", "Você não tem permissão para ver o WhatsApp da empresa")
    const doc = await loadInstance(ctx.companyId, instanceId)
    let indisponivel = false
    try {
        const [state, instances] = await Promise.all([evolution.connectionState(doc.evolutionName, { timeoutMs: 8_000 }), evolution.fetchInstances({ timeoutMs: 8_000 })])
        const info = instances.find((item) => item.name === doc.evolutionName)
        const raw = state.instance.state ?? info?.connectionStatus ?? "close"
        const wasOpen = doc.state === "open"
        if (raw === "open" && (!wasOpen || !doc.numero)) {
            await applyConnectionUpdate(doc, { state: "open", ownerJid: info?.ownerJid ?? null, profileName: info?.profileName ?? null, profilePictureUrl: info?.profilePicUrl ?? null })
        } else if (raw !== doc.state && !(raw === "close" && doc.state === "connecting" && doc.qr)) {
            await patchInstance(doc._id, { state: raw })
            if (raw !== "open") await publishInstance(ctx.companyId, String(doc._id), "conexao", wasOpen)
        } else if (raw === "open") {
            await patchInstance(doc._id, filledProfileFields({ profileName: info?.profileName, profilePictureUrl: info?.profilePicUrl }))
            await refreshOwnerProfile(await reload(doc))
        }
    } catch (error) {
        indisponivel = true
        log(ctx.companyId).warn({ instanceId, code: error instanceof EvolutionError ? error.code : "UNKNOWN" }, "[whatsapp-web] Estado ao vivo indisponível")
    }
    const fresh = await reload(doc)
    return toInstanceDto(fresh, await creatorNames([fresh]), indisponivel)
}

/** Conecta por QR code ou por código de pareamento. Registra o webhook antes (de novo a cada conexão). */
export async function connectInstance(ctx: CompanyContext, instanceId: string, input: ConnectInstanceInput, requestOrigin: string): Promise<WhatsAppWebInstanceDto> {
    requirePermission(ctx, "settings.whatsapp.edit", "Você não tem permissão para conectar instâncias de WhatsApp Web")
    const doc = await loadInstance(ctx.companyId, instanceId)
    await requireAvailable(ctx.companyId)
    await registerInstanceWebhook(doc, requestOrigin)
    try {
        const result = await evolution.connect(doc.evolutionName, input.mode === "pairing" ? input.numero : undefined)
        await patchInstance(doc._id, {
            state: "connecting",
            qrLimitReached: false,
            conflito: null,
            qr: { mode: input.mode, base64: result.base64 ?? null, code: result.code ?? null, pairingCode: result.pairingCode ?? null, count: result.count ?? 1, generatedAt: new Date() },
        })
    } catch (error) {
        toDomainError(error, { companyId: ctx.companyId, action: "conectar" })
    }
    await recordAudit({ ...auditBase(ctx, doc), acao: "EXECUTAR", depois: { acao: "conectar", modo: input.mode } })
    log(ctx.companyId, ctx.auth.userId).info({ instanceId, modo: input.mode }, "[whatsapp-web] Conexão solicitada")
    await publishInstance(ctx.companyId, instanceId, "qrcode")
    const fresh = await reload(doc)
    return toInstanceDto(fresh, await creatorNames([fresh]))
}

export async function renameInstance(ctx: CompanyContext, instanceId: string, rotulo: string): Promise<WhatsAppWebInstanceDto> {
    requirePermission(ctx, "settings.whatsapp.edit", "Você não tem permissão para alterar instâncias de WhatsApp Web")
    const doc = await loadInstance(ctx.companyId, instanceId)
    if (doc.rotulo !== rotulo) {
        await patchInstance(doc._id, { rotulo, updatedBy: oid(ctx.auth.userId) })
        await recordAudit({ ...auditBase(ctx, doc), acao: "ATUALIZAR", antes: { rotulo: doc.rotulo }, depois: { rotulo } })
        log(ctx.companyId, ctx.auth.userId).info({ instanceId }, "[whatsapp-web] Instância renomeada")
        await publishInstance(ctx.companyId, instanceId, "instancias", true)
    }
    const fresh = await reload(doc)
    return toInstanceDto(fresh, await creatorNames([fresh]))
}

/**
 * Interruptor "Ativo" (`settings.whatsapp.select`, R3). Desativada continua conectada, mas não envia nem recebe e sai dos
 * seletores; não ocupa vaga do plano. Reativar passa pela trava do limite (409 `PLAN_LIMIT_REACHED`).
 */
export async function setInstanceActive(ctx: CompanyContext, instanceId: string, ativo: boolean): Promise<WhatsAppWebInstanceDto> {
    requirePermission(ctx, "settings.whatsapp.select", "Você não tem permissão para ativar ou desativar instâncias de WhatsApp Web")
    const doc = await loadInstance(ctx.companyId, instanceId)
    if ((doc.ativo !== false) === ativo) return toInstanceDto(doc, await creatorNames([doc]))
    const write = async (session?: ClientSession) =>
        WhatsAppWebInstance.updateOne({ _id: doc._id, companyId: oid(ctx.companyId), removidaEm: null, ativo: !ativo }, { $set: { ativo, updatedBy: oid(ctx.auth.userId) } }, { session })
    if (ativo) await withTotalPlanSlot(ctx.companyId, "instancias_whatsapp_web", WHATSAPP_WEB_PLAN_LOCKS, write)
    else await write()
    await recordAudit({ ...auditBase(ctx, doc), acao: "ATUALIZAR", antes: { ativo: !ativo }, depois: { ativo } })
    log(ctx.companyId, ctx.auth.userId).info({ instanceId, ativo }, "[whatsapp-web] Instância ativada/desativada")
    await publishInstance(ctx.companyId, instanceId, "instancias", true)
    notifyTotalChanged(ctx.companyId, "instancias_whatsapp_web")
    const fresh = await reload(doc)
    return toInstanceDto(fresh, await creatorNames([fresh]))
}

export type InstanceAction = "restart" | "logout"

/** Reiniciar ou desconectar (desconectar pede confirmação na tela e no assistente). */
export async function runInstanceAction(ctx: CompanyContext, instanceId: string, action: InstanceAction): Promise<WhatsAppWebInstanceDto> {
    requirePermission(ctx, "settings.whatsapp.edit", "Você não tem permissão para alterar instâncias de WhatsApp Web")
    const doc = await loadInstance(ctx.companyId, instanceId)
    try {
        if (action === "restart") await evolution.restart(doc.evolutionName)
        else await evolution.logout(doc.evolutionName)
    } catch (error) {
        // Desconectar uma instância que o servidor já desconectou não é erro.
        if (!(action === "logout" && error instanceof EvolutionError && (error.code === "BAD_REQUEST" || error.code === "NOT_FOUND"))) toDomainError(error, { companyId: ctx.companyId, action })
    }
    if (action === "logout") await patchInstance(doc._id, { state: "close", qr: null, ownerJid: null, numero: null, profileName: null, profilePictureUrl: null, profileFetchedAt: null })
    await recordAudit({ ...auditBase(ctx, doc), acao: "EXECUTAR", depois: { acao: action === "restart" ? "reiniciar" : "desconectar" } })
    log(ctx.companyId, ctx.auth.userId).info({ instanceId, action }, "[whatsapp-web] Ação na instância")
    await publishInstance(ctx.companyId, instanceId, "conexao", action === "logout")
    const fresh = await reload(doc)
    return toInstanceDto(fresh, await creatorNames([fresh]))
}

/**
 * Exclui: some da Evolution e dos seletores (exclusão lógica). As conversas dela ficam só para leitura, com o selo
 * "Removido"; envios automáticos configurados nela passam a falhar com registro.
 */
export async function deleteInstance(ctx: CompanyContext, instanceId: string): Promise<void> {
    requirePermission(ctx, "settings.whatsapp.edit", "Você não tem permissão para excluir instâncias de WhatsApp Web")
    const doc = await loadInstance(ctx.companyId, instanceId)
    try {
        await evolution.deleteInstance(doc.evolutionName)
    } catch (error) {
        // Já não existe no servidor: segue com a exclusão no Zaturno.
        if (!(error instanceof EvolutionError && error.code === "NOT_FOUND")) toDomainError(error, { companyId: ctx.companyId, action: "excluir" })
    }
    await patchInstance(doc._id, { removidaEm: new Date(), ativo: false, webhookSecret: null, state: "close", qr: null, updatedBy: oid(ctx.auth.userId) })
    await recordAudit({ ...auditBase(ctx, doc), acao: "EXCLUIR", antes: { rotulo: doc.rotulo, ativo: doc.ativo !== false, numero: doc.numero ?? null } })
    log(ctx.companyId, ctx.auth.userId).info({ instanceId }, "[whatsapp-web] Instância excluída")
    await publishInstance(ctx.companyId, instanceId, "instancias", true)
    notifyTotalChanged(ctx.companyId, "instancias_whatsapp_web")
}

export async function saveInstanceReadReceipt(ctx: CompanyContext, instanceId: string, input: ReadReceiptFormData): Promise<WhatsAppWebInstanceDto> {
    requirePermission(ctx, "settings.whatsapp.edit", "Você não tem permissão para alterar a confirmação de leitura")
    const doc = await loadInstance(ctx.companyId, instanceId)
    await patchInstance(doc._id, { confirmacaoLeitura: input.confirmacaoLeitura, digitando: input.digitando, updatedBy: oid(ctx.auth.userId) })
    await recordAudit({ ...auditBase(ctx, doc), acao: "ATUALIZAR", antes: { confirmacaoLeitura: doc.confirmacaoLeitura, digitando: doc.digitando }, depois: input })
    await publishInstance(ctx.companyId, instanceId, "instancias")
    const fresh = await reload(doc)
    return toInstanceDto(fresh, await creatorNames([fresh]))
}

/** R4: "Quando alguém responder pelo celular" da instância. */
export async function saveInstancePhoneReply(ctx: CompanyContext, instanceId: string, input: PhoneReplyInput): Promise<WhatsAppWebInstanceDto> {
    requirePermission(ctx, "settings.whatsapp.edit", "Você não tem permissão para alterar instâncias de WhatsApp Web")
    const doc = await loadInstance(ctx.companyId, instanceId)
    await patchInstance(doc._id, { respostaCelular: { modo: input.modo, minutos: input.minutos }, updatedBy: oid(ctx.auth.userId) })
    await recordAudit({ ...auditBase(ctx, doc), acao: "ATUALIZAR", antes: { respostaCelular: doc.respostaCelular }, depois: { respostaCelular: input } })
    await publishInstance(ctx.companyId, instanceId, "instancias")
    const fresh = await reload(doc)
    return toInstanceDto(fresh, await creatorNames([fresh]))
}

/** Decisão do dono (configurável): mensagens recebidas ao vivo por esta instância criam e avançam leads. */
export async function saveInstanceLeads(ctx: CompanyContext, instanceId: string, criaLeads: boolean): Promise<WhatsAppWebInstanceDto> {
    requirePermission(ctx, "settings.whatsapp.edit", "Você não tem permissão para alterar instâncias de WhatsApp Web")
    const doc = await loadInstance(ctx.companyId, instanceId)
    await patchInstance(doc._id, { criaLeads, updatedBy: oid(ctx.auth.userId) })
    await recordAudit({ ...auditBase(ctx, doc), acao: "ATUALIZAR", antes: { criaLeads: doc.criaLeads !== false }, depois: { criaLeads } })
    await publishInstance(ctx.companyId, instanceId, "instancias")
    const fresh = await reload(doc)
    return toInstanceDto(fresh, await creatorNames([fresh]))
}

