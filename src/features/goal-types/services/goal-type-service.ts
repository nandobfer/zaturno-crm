import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Branch } from "@/lib/db/models/Branch"
import { GoalType, type IGoalType } from "@/lib/db/models/GoalType"
import { recordAudit } from "@/lib/audit/record"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { createAuditContext } from "@/lib/db/plugins/audit.plugin"
import { loggerFor } from "@/lib/logger"
import { companyBranchChannel, publishCompanyEvent } from "@/lib/pusher/channels"
import { DEFAULT_GOAL_TYPES, GOAL_TYPES_EVENT, goalTypeKey } from "../constants"
import type { GoalTypeData } from "../schemas"
import type { GoalTypeDto } from "../types"

/**
 * Tipos de meta da empresa (Configurações › Metas). Os três padrões são criados na primeira leitura
 * (idempotente, por `metrica`); a empresa pode renomeá-los e desativá-los, mas não muda o tipo do valor
 * nem a métrica. Tipos novos são personalizados (realizado informado à mão na campanha).
 */

const notFound = () => new DomainError(404, "Tipo de meta não encontrado")

export const toGoalTypeDto = (item: IGoalType): GoalTypeDto => ({
    id: String(item._id),
    nome: item.nome,
    tipoValor: item.tipoValor,
    metrica: item.metrica ?? null,
    ativo: item.ativo !== false,
    padrao: Boolean(item.metrica),
})

/** Cria os tipos padrão que faltam (não recria o que a empresa renomeou: a chave é a métrica). */
export async function ensureDefaultGoalTypes(companyId: string): Promise<void> {
    await dbConnect()
    const existing = new Set((await GoalType.find({ companyId, metrica: { $ne: null } }).select("metrica").lean()).map((item) => item.metrica))
    const missing = DEFAULT_GOAL_TYPES.map((item, index) => ({ ...item, ordem: index })).filter((item) => !existing.has(item.metrica))
    for (const item of missing) {
        try {
            await GoalType.updateOne(
                { companyId: new Types.ObjectId(companyId), metrica: item.metrica },
                { $setOnInsert: { nome: item.nome, chave: goalTypeKey(item.nome), tipoValor: item.tipoValor, ativo: true, ordem: item.ordem, createdBy: "system", createdAt: new Date() } },
                { upsert: true },
            )
        } catch (error) {
            // Corrida entre duas leituras simultâneas ou nome já usado por um tipo personalizado: segue sem o padrão.
            if ((error as { code?: number }).code !== 11000) throw error
        }
    }
}

export async function listGoalTypes(ctx: CompanyContext): Promise<GoalTypeDto[]> {
    await ensureDefaultGoalTypes(ctx.companyId)
    const items = (await GoalType.find({ companyId: ctx.companyId }).sort({ ordem: 1, createdAt: 1 }).lean()) as IGoalType[]
    return items.map(toGoalTypeDto)
}

/** Tipos da empresa por id (para gravar as metas da campanha). */
export async function goalTypesByIds(companyId: string, ids: readonly string[]): Promise<Map<string, IGoalType>> {
    const valid = ids.filter((id) => Types.ObjectId.isValid(id))
    if (!valid.length) return new Map()
    await dbConnect()
    const items = (await GoalType.find({ companyId, _id: { $in: valid.map((id) => new Types.ObjectId(id)) } }).lean()) as IGoalType[]
    return new Map(items.map((item) => [String(item._id), item]))
}

async function notify(ctx: CompanyContext, goalTypeId: string) {
    const branches = await Branch.find({ companyId: ctx.companyId }).select("_id").lean()
    await publishCompanyEvent({
        companyId: ctx.companyId,
        filialId: null,
        event: GOAL_TYPES_EVENT,
        payload: { goalTypeId },
        extraChannels: branches.map((branch) => companyBranchChannel(ctx.companyId, String(branch._id))),
    })
}

const duplicate = () => new DomainError(409, "Já existe um tipo de meta com este nome.", "GOAL_TYPE_DUPLICATE")

export async function createGoalType(ctx: CompanyContext, input: GoalTypeData): Promise<GoalTypeDto> {
    await ensureDefaultGoalTypes(ctx.companyId)
    const chave = goalTypeKey(input.nome)
    if (await GoalType.exists({ companyId: ctx.companyId, chave })) throw duplicate()
    const last = await GoalType.findOne({ companyId: ctx.companyId }).sort({ ordem: -1 }).select("ordem").lean()
    const item = new GoalType({ companyId: ctx.companyId, nome: input.nome, chave, tipoValor: input.tipoValor, metrica: null, ativo: input.ativo, ordem: (last?.ordem ?? 0) + 1 })
    item.set("_auditContext", createAuditContext(ctx.auth.authId))
    try {
        await item.save()
    } catch (error) {
        if ((error as { code?: number }).code === 11000) throw duplicate()
        throw error
    }
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: "TipoMeta", entidadeId: String(item._id), acao: "CRIAR", depois: { nome: item.nome, tipoValor: item.tipoValor, ativo: item.ativo } })
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).info({ goalTypeId: String(item._id) }, "[goal-types] Tipo de meta criado")
    await notify(ctx, String(item._id))
    return toGoalTypeDto(item.toObject() as IGoalType)
}

export async function updateGoalType(ctx: CompanyContext, id: string, input: Partial<GoalTypeData>): Promise<GoalTypeDto> {
    if (!Types.ObjectId.isValid(id)) throw notFound()
    await dbConnect()
    const current = (await GoalType.findOne({ _id: id, companyId: ctx.companyId }).lean()) as IGoalType | null
    if (!current) throw notFound()
    const $set: Record<string, unknown> = {}
    if (input.nome !== undefined && input.nome !== current.nome) {
        const chave = goalTypeKey(input.nome)
        if (await GoalType.exists({ companyId: ctx.companyId, chave, _id: { $ne: current._id } })) throw duplicate()
        Object.assign($set, { nome: input.nome, chave })
    }
    // Nos tipos padrão o tipo do valor acompanha a métrica calculada: não muda.
    if (input.tipoValor !== undefined && !current.metrica && input.tipoValor !== current.tipoValor) $set.tipoValor = input.tipoValor
    if (input.ativo !== undefined && input.ativo !== current.ativo) $set.ativo = input.ativo
    if (Object.keys($set).length === 0) return toGoalTypeDto(current)
    let updated: IGoalType | null
    try {
        updated = (await GoalType.findOneAndUpdate({ _id: current._id, companyId: ctx.companyId }, { $set, _auditContext: createAuditContext(ctx.auth.authId) }, { returnDocument: "after" }).lean()) as IGoalType | null
    } catch (error) {
        if ((error as { code?: number }).code === 11000) throw duplicate()
        throw error
    }
    if (!updated) throw notFound()
    await recordAudit({
        companyId: ctx.companyId,
        userId: ctx.auth.userId,
        authId: ctx.auth.authId,
        entidade: "TipoMeta",
        entidadeId: id,
        acao: "ATUALIZAR",
        antes: { nome: current.nome, tipoValor: current.tipoValor, ativo: current.ativo },
        depois: { nome: updated.nome, tipoValor: updated.tipoValor, ativo: updated.ativo },
    })
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).info({ goalTypeId: id, campos: Object.keys($set) }, "[goal-types] Tipo de meta alterado")
    await notify(ctx, id)
    return toGoalTypeDto(updated)
}
