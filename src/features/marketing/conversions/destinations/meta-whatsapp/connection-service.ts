import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { MarketingEventDefinition, type IMarketingEventDefinition } from "@/lib/db/models/MarketingEventDefinition"
import { MarketingMetaWhatsAppConnection, type IMarketingMetaWhatsAppConnection, type IMetaEventMapping } from "@/lib/db/models/MarketingMetaWhatsAppConnection"
import type { IWhatsAppNumber } from "@/lib/db/models/WhatsAppNumber"
import { DomainError, fieldDomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { recordAudit } from "@/lib/audit/record"
import { encryptSecret, isSecretBoxConfigured } from "@/lib/crypto/secretBox"
import { loggerFor } from "@/lib/logger"
import { findSendingNumber, listSendingNumbers } from "@/features/whatsapp/numbers/directory"
import { assertCanConfigureMarketing, assertCanManageSends, assertCanReadSettings } from "../../../services/access"
import { publishMarketingUpdated } from "../../../services/events"
import { marketingPlanAvailability } from "../../../services/settings-service"
import { marketingAvailability } from "../../services/availability"
import { awaitDepartures } from "../../services/meta-departure"
import { ruleSummary } from "../../utils/rule-summary"
import { ATTENTION_LABELS, META_EVENT_FACT, META_EVENTS, type MetaEvent } from "./constants"
import type { ConnectionCreateData, ConnectionUpdateData } from "./schemas"
import type { MetaConnectionDto, MetaConnectionOptionsDto } from "./types"

/**
 * Vínculos da empresa com a Meta Ads — WhatsApp (ZC-100). A credencial é própria e nunca volta. Nada aqui ativa a
 * transmissão além de `activateConnection`: trocar ativos ou a credencial pausa e exige verificar de novo.
 */

type Connection = IMarketingMetaWhatsAppConnection
type Mappings = ConnectionUpdateData["mapeamentos"]

const AUDIT_ENTITY = "MarketingMetaWhatsApp"
const conflict = () => new DomainError(409, "O vínculo foi alterado por outra pessoa. Recarregue e tente de novo.", "META_CONNECTION_CONFLICT")
const isDuplicated = (error: unknown) => (error as { code?: number }).code === 11000

export const activationNotConfirmed = () => new DomainError(403, "Confirme a ativação de novo.", "ACTIVATION_NOT_CONFIRMED")

/** A confirmação ainda pendente, desta revisão e dentro do prazo pelo relógio do banco, quando ele avalia a gravação que a consome. */
const usable = (prova: string, revisao: number) => ({ "confirmacaoAtivacao.hash": prova, "confirmacaoAtivacao.revisao": revisao, $expr: { $gt: ["$confirmacaoAtivacao.expiraEm", "$$NOW"] } })

export async function findConnection(companyId: string, id: string): Promise<Connection> {
    const notFound = () => new DomainError(404, "Vínculo não encontrado")
    if (!Types.ObjectId.isValid(id)) throw notFound()
    await dbConnect()
    const doc = (await MarketingMetaWhatsAppConnection.findOne({ _id: id, companyId: new Types.ObjectId(companyId) }).lean()) as Connection | null
    if (!doc) throw notFound()
    return doc
}

const activeMappings = (mappings: readonly IMetaEventMapping[]) => mappings.filter((item) => !item.ate)

async function definitionsOf(companyId: string): Promise<IMarketingEventDefinition[]> {
    return (await MarketingEventDefinition.find({ companyId: new Types.ObjectId(companyId) }).sort({ createdAt: 1, _id: 1 }).lean()) as IMarketingEventDefinition[]
}

/** O que falta para transmitir. */
export function activationPending(doc: Pick<Connection, "verificacao" | "atencao" | "mapeamentos">, numeroAtivo: boolean, indisponivel: string | null): string[] {
    return [
        ...(indisponivel ? [indisponivel] : []),
        ...(numeroAtivo ? [] : ["Reative o número do WhatsApp ou escolha outro."]),
        ...(doc.atencao ? [ATTENTION_LABELS[doc.atencao.codigo]] : []),
        ...(doc.verificacao?.aprovada ? [] : ["Verifique o vínculo com a Meta e confirme todos os itens."]),
        ...(activeMappings(doc.mapeamentos).length > 0 ? [] : ["Ligue ao menos um evento comercial."]),
    ]
}

async function unavailable(companyId: string): Promise<string | null> {
    const { impedimento, finalidades } = await marketingAvailability(companyId, new Date())
    if (impedimento) return impedimento === "plano_indisponivel" ? "O plano da empresa não inclui Marketing." : "Ligue o Marketing em Geral."
    return finalidades.includes("compartilhamento") ? null : "Habilite o compartilhamento com plataformas de anúncios em Geral."
}

async function present(companyId: string, docs: readonly Connection[]): Promise<MetaConnectionDto[]> {
    const [definitions, indisponivel, numbers] = await Promise.all([definitionsOf(companyId), unavailable(companyId), listSendingNumbers(companyId, { canais: ["meta"] })])
    const names = new Map(definitions.map((item) => [String(item._id), item]))
    return docs.map((doc) => {
        const number = numbers.find((item) => item.id === String(doc.whatsappNumberId))
        return {
            id: String(doc._id),
            nome: doc.nome,
            numero: number ? { id: number.id, titulo: number.titulo, ativo: number.ativo } : null,
            whatsappNumberId: String(doc.whatsappNumberId),
            wabaId: doc.wabaId,
            contaAnuncios: doc.contaAnuncios,
            datasetId: doc.datasetId,
            credencialConfigurada: Boolean(doc.credencial),
            credencialEm: doc.credencialEm.toISOString(),
            modo: doc.modo,
            ativadaEm: doc.ativadaEm?.toISOString() ?? null,
            atencao: doc.atencao && { codigo: doc.atencao.codigo, texto: ATTENTION_LABELS[doc.atencao.codigo], em: doc.atencao.em.toISOString() },
            verificacao: doc.verificacao && { em: doc.verificacao.em.toISOString(), aprovada: doc.verificacao.aprovada, itens: doc.verificacao.itens.map(({ chave, resultado }) => ({ chave, resultado })) },
            ultimoTeste: doc.ultimoTeste && { em: doc.ultimoTeste.em.toISOString(), resultado: doc.ultimoTeste.resultado },
            mapeamentos: activeMappings(doc.mapeamentos).map((item) => {
                const definition = names.get(String(item.definitionId))
                return { eventoMeta: item.eventoMeta, eventoId: String(item.definitionId), eventoNome: definition?.nome ?? "Evento removido", ativo: Boolean(definition?.ativo) }
            }),
            pendencias: activationPending(doc, Boolean(number?.ativo), indisponivel),
            revisao: doc.revisao,
            atualizadoEm: doc.updatedAt.toISOString(),
        }
    })
}

export const presentConnection = async (doc: Connection): Promise<MetaConnectionDto> => (await present(String(doc.companyId), [doc]))[0]!

export async function listConnections(ctx: CompanyContext): Promise<MetaConnectionDto[]> {
    assertCanReadSettings(ctx)
    await dbConnect()
    return present(ctx.companyId, (await MarketingMetaWhatsAppConnection.find({ companyId: new Types.ObjectId(ctx.companyId) }).sort({ createdAt: 1, _id: 1 }).lean()) as Connection[])
}

export async function getConnection(ctx: CompanyContext, id: string): Promise<MetaConnectionDto> {
    assertCanReadSettings(ctx)
    return presentConnection(await findConnection(ctx.companyId, id))
}

export async function getConnectionOptions(ctx: CompanyContext): Promise<MetaConnectionOptionsDto> {
    assertCanReadSettings(ctx)
    await dbConnect()
    const [numbers, definitions] = await Promise.all([listSendingNumbers(ctx.companyId, { canais: ["meta"] }), definitionsOf(ctx.companyId)])
    return {
        numeros: numbers.flatMap((item) => (item.canal === "meta" && item.number ? [{ id: item.id, titulo: item.titulo, wabaId: item.number.wabaId, ativo: item.ativo }] : [])),
        eventos: definitions.flatMap((item) => {
            const eventoMeta = META_EVENTS.find((event) => META_EVENT_FACT[event] === item.acontecimento)
            return eventoMeta ? [{ id: String(item._id), nome: item.nome, resumo: ruleSummary(item.acontecimento, null), eventoMeta, ativo: item.ativo }] : []
        }),
    }
}

async function requireNumber(companyId: string, id: string): Promise<IWhatsAppNumber> {
    const number = await findSendingNumber(companyId, id)
    if (number?.canal !== "meta" || !number.number) throw fieldDomainError(422, "Escolha um número oficial da empresa.", "META_NUMBER_REQUIRED", "whatsappNumberId")
    if (!number.ativo) throw fieldDomainError(422, "Este número está desativado.", "META_NUMBER_INACTIVE", "whatsappNumberId")
    return number.number
}

/** A compatibilidade é pelo acontecimento, nunca pelo nome do evento. */
async function assertMappings(companyId: string, mappings: Mappings): Promise<void> {
    const definitions = new Map((await definitionsOf(companyId)).map((item) => [String(item._id), item]))
    mappings.forEach((item, index) => {
        const definition = definitions.get(item.eventoId)
        const field = `mapeamentos.${index}.eventoId`
        if (!definition) throw fieldDomainError(422, "Evento não encontrado.", "META_EVENT_NOT_FOUND", field)
        if (META_EVENT_FACT[item.eventoMeta] !== definition.acontecimento) throw fieldDomainError(422, `“${definition.nome}” não é compatível com este evento da Meta.`, "META_EVENT_INCOMPATIBLE", field)
    })
}

/** Quem sai ganha fim; quem entra vale a partir de agora. O que continua mantém a vigência. */
export function nextMappings(current: readonly IMetaEventMapping[], wanted: Mappings, now: Date): IMetaEventMapping[] {
    const key = (eventoMeta: MetaEvent, id: unknown) => `${eventoMeta}:${String(id)}`
    const keep = new Set(wanted.map((item) => key(item.eventoMeta, item.eventoId)))
    const active = new Set(activeMappings(current).map((item) => key(item.eventoMeta, item.definitionId)))
    return [
        ...current.map((item) => (item.ate || keep.has(key(item.eventoMeta, item.definitionId)) ? item : { ...item, ate: now })),
        ...wanted.filter((item) => !active.has(key(item.eventoMeta, item.eventoId))).map((item) => ({ eventoMeta: item.eventoMeta, definitionId: new Types.ObjectId(item.eventoId), desde: now, ate: null })),
    ]
}

/** Sem a credencial: nem o fato de ela mudar leva o valor. */
const auditView = (doc: Connection) => ({
    nome: doc.nome,
    whatsappNumberId: String(doc.whatsappNumberId),
    wabaId: doc.wabaId,
    contaAnuncios: doc.contaAnuncios,
    datasetId: doc.datasetId,
    modo: doc.modo,
    atencao: doc.atencao?.codigo ?? null,
    verificacaoAprovada: doc.verificacao?.aprovada ?? null,
    credencialEm: doc.credencialEm,
    mapeamentos: activeMappings(doc.mapeamentos).map((item) => ({ eventoMeta: item.eventoMeta, eventoId: String(item.definitionId) })),
})

export async function settleConnection(ctx: CompanyContext, before: Connection | null, after: Connection, operacao: string): Promise<MetaConnectionDto> {
    const entidadeId = String(after._id)
    await recordAudit({
        companyId: ctx.companyId,
        userId: ctx.auth.userId,
        authId: ctx.auth.authId,
        entidade: AUDIT_ENTITY,
        entidadeId,
        acao: before ? "ATUALIZAR" : "CRIAR",
        ...(before ? { antes: auditView(before) } : {}),
        depois: { ...auditView(after), operacao },
    })
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId, module: "marketing" }).info({ conexaoId: entidadeId, operacao, modo: after.modo }, "[marketing] Vínculo da Meta Ads — WhatsApp alterado")
    // Pausa, edição e reconexão só concluem depois das chamadas que a revisão anterior já tinha autorizado.
    if (before) await awaitDepartures(after.companyId, { conexaoId: after._id })
    await publishMarketingUpdated(ctx.companyId)
    return presentConnection(after)
}

/** Grava sobre a revisão lida. `prova` = a confirmação que esta gravação consome. */
export async function saveConnection(ctx: CompanyContext, before: Connection, change: Partial<Connection>, prova: string | null = null): Promise<Connection> {
    try {
        const saved = (await MarketingMetaWhatsAppConnection.findOneAndUpdate(
            { _id: before._id, companyId: before.companyId, revisao: before.revisao, ...(prova ? usable(prova, before.revisao) : {}) },
            { $set: { ...change, updatedBy: ctx.auth.userId, updatedAt: new Date() }, $inc: { revisao: 1 } },
            { returnDocument: "after" },
        ).lean()) as Connection | null
        if (!saved) {
            if (prova) await refuseProof(before)
            throw conflict()
        }
        return saved
    } catch (error) {
        if (isDuplicated(error)) throw duplicated(change)
        throw error
    }
}

/** Zero correspondências: o vínculo mudou (409) ou a confirmação venceu ou já foi usada (403). */
async function refuseProof({ _id, companyId, revisao }: Connection): Promise<never> {
    assertRevision(await findConnection(String(companyId), String(_id)), revisao)
    throw activationNotConfirmed()
}

const duplicated = (change: Partial<Connection>) =>
    change.modo === "transmissao"
        ? new DomainError(409, "Outro vínculo já transmite por este número. Pause-o antes.", "META_NUMBER_ALREADY_ACTIVE")
        : new DomainError(409, "Já existe um vínculo com este número, conta e conjunto de dados.", "META_CONNECTION_DUPLICATED")

export function assertRevision(doc: Pick<Connection, "revisao">, revisao: number): void {
    if (doc.revisao !== revisao) throw conflict()
}

function sealed(value: string) {
    if (!isSecretBoxConfigured()) throw new DomainError(409, "O servidor não está pronto para guardar credenciais. Fale com o suporte.", "ENCRYPTION_KEY_MISSING")
    return encryptSecret(value)
}

async function assertPlan(companyId: string): Promise<void> {
    const plan = await marketingPlanAvailability(companyId)
    if (!plan.available) throw new DomainError(409, plan.reason!, "MARKETING_PLAN_UNAVAILABLE")
}

export async function createConnection(ctx: CompanyContext, input: ConnectionCreateData, now = new Date()): Promise<MetaConnectionDto> {
    await assertCanConfigureMarketing(ctx)
    await dbConnect()
    await assertPlan(ctx.companyId)
    const number = await requireNumber(ctx.companyId, input.whatsappNumberId)
    await assertMappings(ctx.companyId, input.mapeamentos)
    const autor = ctx.auth.userId
    const doc: Connection = {
        _id: new Types.ObjectId(),
        companyId: new Types.ObjectId(ctx.companyId),
        nome: input.nome,
        whatsappNumberId: number._id,
        wabaId: number.wabaId,
        contaAnuncios: input.contaAnuncios,
        datasetId: input.datasetId,
        credencial: sealed(input.credencial),
        credencialEm: now,
        modo: "simulacao",
        ativadaEm: null,
        atencao: null,
        verificacao: null,
        ultimoTeste: null,
        mapeamentos: nextMappings([], input.mapeamentos, now),
        usadaEm: null,
        confirmacaoAtivacao: null,
        revisao: 1,
        createdBy: autor,
        updatedBy: autor,
        createdAt: now,
        updatedAt: now,
    }
    try {
        await MarketingMetaWhatsAppConnection.create(doc)
    } catch (error) {
        if (isDuplicated(error)) throw duplicated({})
        throw error
    }
    return settleConnection(ctx, null, doc, "cadastro")
}

/** Depois de trocar ativo ou credencial, só volta a transmitir com verificação e ativação novas. */
const suspended = (doc: Connection): Partial<Connection> => ({ verificacao: null, ultimoTeste: null, ...(doc.modo === "transmissao" ? { modo: "pausado" as const, ativadaEm: null } : {}) })

export async function updateConnection(ctx: CompanyContext, id: string, input: ConnectionUpdateData, now = new Date()): Promise<MetaConnectionDto> {
    await assertCanConfigureMarketing(ctx)
    const before = await findConnection(ctx.companyId, id)
    assertRevision(before, input.revisao)
    await assertPlan(ctx.companyId)
    const number = await requireNumber(ctx.companyId, input.whatsappNumberId)
    await assertMappings(ctx.companyId, input.mapeamentos)
    const assets = { whatsappNumberId: number._id, wabaId: number.wabaId, contaAnuncios: input.contaAnuncios, datasetId: input.datasetId }
    const moved = (Object.keys(assets) as Array<keyof typeof assets>).some((field) => String(assets[field]) !== String(before[field]))
    const after = await saveConnection(ctx, before, { nome: input.nome, ...assets, mapeamentos: nextMappings(before.mapeamentos, input.mapeamentos, now), ...(moved ? suspended(before) : {}) })
    return settleConnection(ctx, before, after, "configuracao")
}

export async function reconnectConnection(ctx: CompanyContext, id: string, input: { revisao: number; credencial: string }, now = new Date()): Promise<MetaConnectionDto> {
    await assertCanConfigureMarketing(ctx)
    const before = await findConnection(ctx.companyId, id)
    assertRevision(before, input.revisao)
    const after = await saveConnection(ctx, before, { credencial: sealed(input.credencial), credencialEm: now, atencao: null, ...suspended(before) })
    return settleConnection(ctx, before, after, "reconexao")
}

/** A única porta para transmitir. Vale para os fatos a partir de agora. `prova` vem de `assertActivationProof` e serve uma vez. */
export async function activateConnection(ctx: CompanyContext, id: string, revisao: number, prova: string | null, now = new Date()): Promise<MetaConnectionDto> {
    await assertCanManageSends(ctx)
    const before = await findConnection(ctx.companyId, id)
    assertRevision(before, revisao)
    if (before.modo === "transmissao" && !before.atencao) {
        if (prova) {
            const used = await MarketingMetaWhatsAppConnection.updateOne({ _id: before._id, companyId: before.companyId, revisao, ...usable(prova, revisao) }, { $set: { confirmacaoAtivacao: null } })
            if (used.matchedCount === 0) await refuseProof(before)
        }
        return presentConnection(before)
    }
    const { pendencias } = await presentConnection(before)
    if (pendencias.length > 0) throw new DomainError(422, pendencias.join(" "), "META_CONNECTION_PENDING", { pendencias })
    const after = await saveConnection(ctx, before, { modo: "transmissao", ativadaEm: now, confirmacaoAtivacao: null }, prova)
    return settleConnection(ctx, before, after, "ativacao")
}

export async function pauseConnection(ctx: CompanyContext, id: string, revisao: number): Promise<MetaConnectionDto> {
    await assertCanManageSends(ctx)
    const before = await findConnection(ctx.companyId, id)
    assertRevision(before, revisao)
    if (before.modo === "pausado") {
        await awaitDepartures(before.companyId, { conexaoId: before._id })
        return presentConnection(before)
    }
    const after = await saveConnection(ctx, before, { modo: "pausado", ativadaEm: null })
    return settleConnection(ctx, before, after, "pausa")
}
