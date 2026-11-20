import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { PaymentCondition, type IPaymentCondition } from "@/lib/db/models/PaymentCondition"
import { createAuditContext } from "@/lib/db/plugins/audit.plugin"
import { recordAudit } from "@/lib/audit/record"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { loggerFor } from "@/lib/logger"
import { publishCompanyEvent } from "@/lib/pusher/channels"
import { normalizeText } from "@/lib/constants/ufs"
import { BASE_CONDITION_LABEL, PAYMENT_CONDITION_LIMITS, PAYMENT_CONDITIONS_EVENT } from "../constants"
import { BASE_CONDITION } from "../pricing"
import { paymentConditionKeyFromLabel, type PaymentConditionData, type PaymentConditionUpdate } from "../payment-condition-schemas"
import type { PaymentConditionDto } from "../types"

/**
 * Condições de pagamento da empresa (ADR 0004). A base `a_vista` é criada sob demanda (upsert
 * idempotente) e vem sempre primeiro; as demais seguem a `ordem`. O nome é o cabeçalho da coluna na
 * planilha de preços, por isso é único entre as ativas. Toda leitura e gravação filtra pela empresa.
 */

const isBase = (condition: Pick<IPaymentCondition, "chave">) => condition.chave === BASE_CONDITION

export function toPaymentConditionDto(condition: IPaymentCondition): PaymentConditionDto {
    return {
        id: String(condition._id),
        chave: condition.chave,
        rotulo: condition.rotulo,
        parcelas: condition.parcelas,
        valorInformado: condition.valorInformado,
        base: isBase(condition),
        arquivado: Boolean(condition.arquivadoEm),
    }
}

async function ensureBase(companyId: string): Promise<void> {
    try {
        await PaymentCondition.updateOne(
            { companyId: new Types.ObjectId(companyId), chave: BASE_CONDITION },
            { $setOnInsert: { rotulo: BASE_CONDITION_LABEL, parcelas: 1, valorInformado: "total", ordem: 0, arquivadoEm: null } },
            { upsert: true },
        )
    } catch (error) {
        // Duas leituras ao mesmo tempo: a outra já criou a base.
        if ((error as { code?: number }).code !== 11000) throw error
    }
}

/** Base primeiro, ativas na ordem, arquivadas por último. */
export async function listPaymentConditions(companyId: string): Promise<PaymentConditionDto[]> {
    await dbConnect()
    await ensureBase(companyId)
    const rows = (await PaymentCondition.find({ companyId }).sort({ ordem: 1, _id: 1 }).lean()) as IPaymentCondition[]
    const dtos = rows.map(toPaymentConditionDto)
    return [...dtos.filter((item) => item.base), ...dtos.filter((item) => !item.base && !item.arquivado), ...dtos.filter((item) => item.arquivado)]
}

async function notify(ctx: CompanyContext) {
    await publishCompanyEvent({ companyId: ctx.companyId, filialId: null, event: PAYMENT_CONDITIONS_EVENT, payload: {} })
}

async function assertLabelFree(companyId: string, rotulo: string, exceptId?: Types.ObjectId) {
    const active = await PaymentCondition.find({ companyId, arquivadoEm: null, ...(exceptId ? { _id: { $ne: exceptId } } : {}) })
        .select("rotulo")
        .lean()
    if (active.some((item) => normalizeText(item.rotulo) === normalizeText(rotulo))) {
        throw new DomainError(409, `Já existe uma condição chamada "${rotulo}": o nome é a coluna da planilha de preços`, "PAYMENT_CONDITION_LABEL_TAKEN", { campo: "rotulo" })
    }
}

async function assertBelowLimit(companyId: string) {
    if ((await PaymentCondition.countDocuments({ companyId, arquivadoEm: null })) >= PAYMENT_CONDITION_LIMITS.ativas) {
        throw new DomainError(409, `Limite de ${PAYMENT_CONDITION_LIMITS.ativas} condições ativas: arquive uma antes de criar ou restaurar outra`, "PAYMENT_CONDITION_LIMIT")
    }
}

/** Chave do nome; se já existe (mesmo arquivada, ou a base), acrescenta _2, _3… */
async function freeKey(companyId: string, rotulo: string): Promise<string> {
    const base = paymentConditionKeyFromLabel(rotulo)
    for (let n = 1; n <= 20; n++) {
        const candidate = n === 1 ? base : `${base.slice(0, 37)}_${n}`
        if (!(await PaymentCondition.exists({ companyId, chave: candidate }))) return candidate
    }
    throw new DomainError(409, "Não foi possível gerar a chave da condição: use outro nome", "PAYMENT_CONDITION_KEY_TAKEN", { campo: "rotulo" })
}

export async function createPaymentCondition(ctx: CompanyContext, input: PaymentConditionData): Promise<PaymentConditionDto> {
    await dbConnect()
    await ensureBase(ctx.companyId)
    await assertBelowLimit(ctx.companyId)
    await assertLabelFree(ctx.companyId, input.rotulo)
    const chave = await freeKey(ctx.companyId, input.rotulo)
    const last = await PaymentCondition.findOne({ companyId: ctx.companyId }).sort({ ordem: -1 }).select("ordem").lean()
    const condition = new PaymentCondition({ ...input, chave, companyId: new Types.ObjectId(ctx.companyId), ordem: (last?.ordem ?? 0) + 1 })
    condition.set("_auditContext", createAuditContext(ctx.auth.authId))
    try {
        await condition.save()
    } catch (error) {
        if ((error as { code?: number }).code === 11000) throw new DomainError(409, "Outra pessoa acabou de criar uma condição com esse nome: tente de novo", "PAYMENT_CONDITION_KEY_TAKEN", { campo: "rotulo" })
        throw error
    }
    const dto = toPaymentConditionDto(condition.toObject() as IPaymentCondition)
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: "CondicaoPagamento", entidadeId: dto.id, acao: "CRIAR", depois: { chave, rotulo: dto.rotulo, parcelas: dto.parcelas, valorInformado: dto.valorInformado } })
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).info({ chave }, "[products] Condição de pagamento criada")
    await notify(ctx)
    return dto
}

async function findCondition(ctx: CompanyContext, id: string): Promise<IPaymentCondition> {
    if (!Types.ObjectId.isValid(id)) throw new DomainError(404, "Condição não encontrada", "NOT_FOUND")
    const condition = (await PaymentCondition.findOne({ _id: id, companyId: ctx.companyId }).lean()) as IPaymentCondition | null
    if (!condition) throw new DomainError(404, "Condição não encontrada", "NOT_FOUND")
    return condition
}

/** Renomear, arquivar ou restaurar. A base não arquiva; restaurar respeita o limite e o nome único. */
export async function updatePaymentCondition(ctx: CompanyContext, id: string, input: PaymentConditionUpdate): Promise<PaymentConditionDto> {
    await dbConnect()
    const current = await findCondition(ctx, id)
    const $set: Partial<Pick<IPaymentCondition, "rotulo" | "arquivadoEm">> = {}
    if (input.arquivado === true && !current.arquivadoEm) {
        if (isBase(current)) throw new DomainError(422, "A condição base (preço cheio) não pode ser arquivada", "BASE_CONDITION_LOCKED")
        $set.arquivadoEm = new Date()
    }
    const restoring = input.arquivado === false && Boolean(current.arquivadoEm)
    if (restoring) {
        await assertBelowLimit(ctx.companyId)
        $set.arquivadoEm = null
    }
    if (input.rotulo !== undefined && input.rotulo !== current.rotulo) $set.rotulo = input.rotulo
    // Nome único entre as ativas: vale para o nome novo e para quem volta do arquivo.
    const stillActive = $set.arquivadoEm === undefined ? !current.arquivadoEm : $set.arquivadoEm === null
    if (stillActive && ($set.rotulo !== undefined || restoring)) await assertLabelFree(ctx.companyId, $set.rotulo ?? current.rotulo, current._id)
    if (Object.keys($set).length === 0) return toPaymentConditionDto(current)

    await PaymentCondition.updateOne({ _id: current._id, companyId: ctx.companyId }, { $set, _auditContext: createAuditContext(ctx.auth.authId) })
    const after = await findCondition(ctx, id)
    await recordAudit({
        companyId: ctx.companyId,
        userId: ctx.auth.userId,
        authId: ctx.auth.authId,
        entidade: "CondicaoPagamento",
        entidadeId: id,
        acao: "ATUALIZAR",
        antes: { rotulo: current.rotulo, arquivado: Boolean(current.arquivadoEm) },
        depois: { rotulo: after.rotulo, arquivado: Boolean(after.arquivadoEm) },
    })
    await notify(ctx)
    return toPaymentConditionDto(after)
}

/** Nova ordem das condições ativas que não são a base (a base fica sempre primeiro). */
export async function reorderPaymentConditions(ctx: CompanyContext, ids: string[]): Promise<PaymentConditionDto[]> {
    await dbConnect()
    const active = await PaymentCondition.find({ companyId: ctx.companyId, arquivadoEm: null, chave: { $ne: BASE_CONDITION } }).select("_id").lean()
    const expected = new Set(active.map((item) => String(item._id)))
    if (ids.length !== expected.size || new Set(ids).size !== ids.length || ids.some((id) => !expected.has(id))) {
        throw new DomainError(409, "A lista de condições mudou: recarregue e tente de novo", "PAYMENT_CONDITIONS_CHANGED")
    }
    await PaymentCondition.bulkWrite(ids.map((id, index) => ({ updateOne: { filter: { _id: new Types.ObjectId(id), companyId: new Types.ObjectId(ctx.companyId) }, update: { $set: { ordem: index + 1 } } } })))
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: "CondicaoPagamento", entidadeId: "ordem", acao: "ATUALIZAR", depois: { ordem: ids } })
    await notify(ctx)
    return listPaymentConditions(ctx.companyId)
}
