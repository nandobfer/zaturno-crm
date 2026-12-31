import { randomUUID } from "crypto"
import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { inTransaction } from "@/lib/db/transaction"
import { MarketingEventDefinition, type IMarketingEventDefinition } from "@/lib/db/models/MarketingEventDefinition"
import { MarketingEventVersion, type IMarketingEventVersion } from "@/lib/db/models/MarketingEventVersion"
import { User } from "@/lib/db/models/User"
import { DomainError, fieldDomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { recordAudit } from "@/lib/audit/record"
import { loggerFor } from "@/lib/logger"
import { assertCanConfigureMarketing, assertCanReadSettings } from "../../services/access"
import { publishMarketingUpdated } from "../../services/events"
import { marketingPlanAvailability } from "../../services/settings-service"
import { EVENT_SUGGESTIONS, REFERENCE_OF, type ConversionFact } from "../constants"
import type { EventCreateData, EventUpdateData } from "../schemas"
import type { ConversionEventDto, ConversionEventsDto, ConversionEventVersionDto, EventOptionsDto } from "../types"
import { ruleSummary } from "../utils/rule-summary"
import { marketingAvailability } from "./availability"
import { loadEventOptions, resolveReference } from "./event-options-service"

/**
 * Eventos comerciais da empresa (ZC-95). Toda edição efetiva cria uma versão imutável, que vale para os fatos a partir
 * dela; o passado continua ligado à versão que o reconheceu.
 */
const AUDIT_ENTITY = "MarketingEvento"
const UNAVAILABLE = {
    plano_indisponivel: "O plano da empresa não inclui Marketing: nenhum evento é processado.",
    marketing_desligado: "O Marketing está desligado: ligue em Geral para os eventos serem processados.",
} as const

type EventRule = Pick<IMarketingEventDefinition, "nome" | "descricao" | "acontecimento" | "referencia" | "ativo">
const RULE_FIELDS = ["nome", "descricao", "acontecimento", "referencia", "ativo"] as const
const ruleOf = (source: EventRule): EventRule => ({ nome: source.nome, descricao: source.descricao, acontecimento: source.acontecimento, referencia: source.referencia, ativo: source.ativo })

const notFound = () => new DomainError(404, "Evento não encontrado")
const conflict = () => new DomainError(409, "O evento foi alterado por outra pessoa. Recarregue e tente de novo.", "MARKETING_EVENT_CONFLICT")

export async function findDefinition(companyId: string, eventId: string): Promise<IMarketingEventDefinition> {
    if (!Types.ObjectId.isValid(eventId)) throw notFound()
    await dbConnect()
    const doc = (await MarketingEventDefinition.findOne({ _id: eventId, companyId: new Types.ObjectId(companyId) }).lean()) as IMarketingEventDefinition | null
    if (!doc) throw notFound()
    return doc
}

async function namesOf(ids: readonly string[]): Promise<Map<string, string>> {
    const valid = [...new Set(ids)].filter((id) => Types.ObjectId.isValid(id))
    const users = valid.length ? ((await User.find({ _id: { $in: valid } }).select("nome").lean()) as unknown as Array<{ _id: Types.ObjectId; nome?: string }>) : []
    return new Map(users.map((user) => [String(user._id), user.nome ?? "Pessoa sem nome"]))
}

function toDto(doc: IMarketingEventDefinition, options: EventOptionsDto, unavailable: string | null, names: Map<string, string>): ConversionEventDto {
    const { nome: referenciaNome, problema } = resolveReference(options, doc.acontecimento, doc.referencia)
    return {
        id: String(doc._id),
        nome: doc.nome,
        descricao: doc.descricao,
        acontecimento: doc.acontecimento,
        referencia: doc.referencia,
        referenciaNome,
        ativo: doc.ativo,
        situacao: !doc.ativo ? "desativado" : unavailable ? "indisponivel" : problema ? "atencao" : "ativo",
        problema: problema ?? (doc.ativo ? unavailable : null),
        resumo: ruleSummary(doc.acontecimento, referenciaNome),
        versao: doc.versao,
        atualizadoEm: doc.updatedAt.toISOString(),
        atualizadoPorNome: names.get(doc.updatedBy) ?? null,
    }
}

async function unavailableReason(companyId: string): Promise<string | null> {
    const { impedimento } = await marketingAvailability(companyId, new Date())
    return impedimento ? UNAVAILABLE[impedimento] : null
}

async function present(ctx: CompanyContext, doc: IMarketingEventDefinition): Promise<ConversionEventDto> {
    const [options, unavailable, names] = await Promise.all([loadEventOptions(ctx), unavailableReason(ctx.companyId), namesOf([doc.updatedBy])])
    return toDto(doc, options, unavailable, names)
}

export async function listEvents(ctx: CompanyContext): Promise<ConversionEventsDto> {
    assertCanReadSettings(ctx)
    await dbConnect()
    const docs = (await MarketingEventDefinition.find({ companyId: new Types.ObjectId(ctx.companyId) }).sort({ createdAt: 1, _id: 1 }).lean()) as IMarketingEventDefinition[]
    const [options, indisponivel, names] = await Promise.all([loadEventOptions(ctx), unavailableReason(ctx.companyId), namesOf(docs.map((doc) => doc.updatedBy))])
    return { eventos: docs.map((doc) => toDto(doc, options, indisponivel, names)), sugestoes: EVENT_SUGGESTIONS.map((item) => ({ ...item })), indisponivel }
}

export async function getEvent(ctx: CompanyContext, eventId: string): Promise<ConversionEventDto> {
    assertCanReadSettings(ctx)
    return present(ctx, await findDefinition(ctx.companyId, eventId))
}

export async function listEventVersions(ctx: CompanyContext, eventId: string): Promise<ConversionEventVersionDto[]> {
    assertCanReadSettings(ctx)
    const definition = await findDefinition(ctx.companyId, eventId)
    const docs = (await MarketingEventVersion.find({ companyId: definition.companyId, definitionId: definition._id }).sort({ versao: -1 }).lean()) as IMarketingEventVersion[]
    const names = await namesOf(docs.map((doc) => doc.autor))
    return docs.map((doc) => ({
        versao: doc.versao,
        nome: doc.nome,
        descricao: doc.descricao,
        referencia: doc.referencia,
        referenciaNome: doc.referenciaNome ?? null,
        resumo: ruleSummary(doc.acontecimento, doc.referenciaNome ?? null),
        ativo: doc.ativo,
        inicio: doc.inicio.toISOString(),
        fim: doc.fim?.toISOString() ?? null,
        autorNome: names.get(doc.autor) ?? null,
    }))
}

async function assertPlan(companyId: string, now: Date): Promise<void> {
    const plan = await marketingPlanAvailability(companyId, now)
    if (!plan.available) throw new DomainError(409, plan.reason!, "MARKETING_PLAN_UNAVAILABLE")
}

/** `exigida` recusa a referência que não funciona. Devolve o nome atual, para a versão guardar. */
async function referenceName(ctx: CompanyContext, acontecimento: ConversionFact, referencia: string | null, exigida: boolean): Promise<string | null> {
    const { nome, problema } = resolveReference(await loadEventOptions(ctx), acontecimento, referencia)
    if (problema && exigida) throw fieldDomainError(422, problema, "MARKETING_EVENT_REFERENCE", "referencia")
    return nome
}

async function settle(ctx: CompanyContext, doc: IMarketingEventDefinition, antes: EventRule | null): Promise<ConversionEventDto> {
    const entidadeId = String(doc._id)
    await recordAudit({
        companyId: ctx.companyId,
        userId: ctx.auth.userId,
        authId: ctx.auth.authId,
        entidade: AUDIT_ENTITY,
        entidadeId,
        acao: antes ? "ATUALIZAR" : "CRIAR",
        ...(antes ? { antes: { ...antes, versao: doc.versao - 1 } } : {}),
        depois: { ...ruleOf(doc), versao: doc.versao },
    })
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId, module: "marketing" }).info({ eventoId: entidadeId, versao: doc.versao, ativo: doc.ativo }, "[marketing] Evento de conversão salvo")
    await publishMarketingUpdated(ctx.companyId)
    return present(ctx, doc)
}

export async function createEvent(ctx: CompanyContext, input: EventCreateData, now = new Date()): Promise<ConversionEventDto> {
    await assertCanConfigureMarketing(ctx)
    await assertPlan(ctx.companyId, now)
    const rule = { ...ruleOf(input), referencia: REFERENCE_OF[input.acontecimento] ? input.referencia : null }
    const referenciaNome = await referenceName(ctx, rule.acontecimento, rule.referencia, true)
    const companyId = new Types.ObjectId(ctx.companyId)
    const autor = ctx.auth.userId
    const doc: IMarketingEventDefinition = { _id: new Types.ObjectId(), companyId, chave: randomUUID(), ...rule, versao: 1, createdBy: autor, createdAt: now, updatedBy: autor, updatedAt: now }
    await inTransaction(async (session) => {
        await MarketingEventDefinition.create([doc], { session })
        await MarketingEventVersion.create([{ companyId, definitionId: doc._id, versao: 1, ...rule, referenciaNome, inicio: now, fim: null, autor }], { session })
    })
    return settle(ctx, doc, null)
}

export async function updateEvent(ctx: CompanyContext, eventId: string, input: EventUpdateData, now = new Date()): Promise<ConversionEventDto> {
    await assertCanConfigureMarketing(ctx)
    const current = await findDefinition(ctx.companyId, eventId)
    if (current.versao !== input.versao) throw conflict()
    const acontecimento = input.acontecimento ?? current.acontecimento
    const kept = acontecimento === current.acontecimento ? current.referencia : null
    const rule: EventRule = {
        nome: input.nome ?? current.nome,
        descricao: input.descricao ?? current.descricao,
        acontecimento,
        referencia: REFERENCE_OF[acontecimento] ? (input.referencia !== undefined ? input.referencia : kept) : null,
        ativo: input.ativo ?? current.ativo,
    }
    if (RULE_FIELDS.every((field) => rule[field] === current[field])) return present(ctx, current)
    if (rule.ativo) await assertPlan(ctx.companyId, now)
    // Desativar é sempre possível, mesmo com a referência quebrada.
    const remapped = acontecimento !== current.acontecimento || rule.referencia !== current.referencia
    const currentName = await referenceName(ctx, acontecimento, rule.referencia, rule.ativo || remapped)
    const versao = current.versao + 1
    const { companyId } = current
    const autor = ctx.auth.userId
    await inTransaction(async (session) => {
        const saved = await MarketingEventDefinition.updateOne({ _id: current._id, companyId, versao: current.versao }, { $set: { ...rule, versao, updatedBy: autor, updatedAt: now } }, { session })
        if (saved.matchedCount === 0) throw conflict()
        const previous = (await MarketingEventVersion.findOneAndUpdate({ companyId, definitionId: current._id, versao: current.versao }, { $set: { fim: now } }, { session }).lean()) as IMarketingEventVersion | null
        // Referência já removida: segue o último nome conhecido.
        const referenciaNome = currentName ?? (remapped ? null : (previous?.referenciaNome ?? null))
        await MarketingEventVersion.create([{ companyId, definitionId: current._id, versao, ...rule, referenciaNome, inicio: now, fim: null, autor }], { session })
    })
    return settle(ctx, { ...current, ...rule, versao, updatedBy: autor, updatedAt: now }, ruleOf(current))
}
