import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { ClassificadorAffinity, type IClassificadorAffinity } from "@/lib/db/models/ClassificadorAffinity"
import { Product } from "@/lib/db/models/Product"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { recordAudit } from "@/lib/audit/record"
import { AFFINITY_AUDIT_ENTITY, CLASSIFICADOR_AFFINITIES_EVENT } from "../constants"
import type { AffinityInput } from "../schemas"
import type { AffinityDto } from "../types"
import { loadCatalogFamilies, publishClassificadorEvent } from "./catalog"
import { assertCanConfigure } from "./settings-service"

/**
 * Produtos afins (aba Indicação): pares sem ordem, únicos por empresa. Cadastro à mão nasce ativo;
 * sugestão da IA nasce inativa com o selo. Ativar, inativar e excluir são auditados.
 */

export const sortedPair = (a: string, b: string): [string, string] => (a < b ? [a, b] : [b, a])

export async function listAffinities(ctx: CompanyContext): Promise<AffinityDto[]> {
    await assertCanConfigure(ctx)
    await dbConnect()
    const [pairs, catalog] = await Promise.all([
        ClassificadorAffinity.find({ companyId: new Types.ObjectId(ctx.companyId) }).sort({ ativo: -1, criadoEm: -1 }).lean() as Promise<IClassificadorAffinity[]>,
        loadCatalogFamilies(ctx.companyId),
    ])
    const product = (id: Types.ObjectId) => {
        const found = catalog.names.get(String(id))
        return { id: String(id), nome: found?.nome ?? "Produto excluído", sku: found?.sku ?? "", ativo: found?.ativo ?? false }
    }
    return pairs.map((pair) => ({
        id: String(pair._id),
        produtoA: product(pair.produtoA),
        produtoB: product(pair.produtoB),
        justificativa: pair.justificativa ?? "",
        ativo: pair.ativo === true,
        sugeridoPorIa: pair.sugeridoPorIa === true,
        clientes: pair.clientes ?? null,
    }))
}

async function publish(companyId: string) {
    await publishClassificadorEvent(companyId, CLASSIFICADOR_AFFINITIES_EVENT, {})
}

export async function createAffinity(ctx: CompanyContext, input: AffinityInput): Promise<AffinityDto[]> {
    await assertCanConfigure(ctx)
    await dbConnect()
    const companyId = new Types.ObjectId(ctx.companyId)
    const [a, b] = sortedPair(input.produtoA, input.produtoB)
    const found = await Product.countDocuments({ companyId, _id: { $in: [a, b] } })
    if (found !== 2) throw new DomainError(422, "Produto não encontrado no catálogo", "PRODUCT_NOT_FOUND")
    if (await ClassificadorAffinity.exists({ companyId, produtoA: a, produtoB: b })) throw new DomainError(409, "Este par já está na lista.", "AFFINITY_EXISTS")
    const pair = await ClassificadorAffinity.create({ companyId, produtoA: a, produtoB: b, justificativa: input.justificativa, ativo: true, sugeridoPorIa: false, criadoPor: ctx.auth.userId })
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: AFFINITY_AUDIT_ENTITY, entidadeId: String(pair._id), acao: "CRIAR", depois: { produtoA: a, produtoB: b, justificativa: input.justificativa, ativo: true } })
    await publish(ctx.companyId)
    return listAffinities(ctx)
}

async function findPair(ctx: CompanyContext, id: string): Promise<IClassificadorAffinity> {
    if (!Types.ObjectId.isValid(id)) throw new DomainError(404, "Par não encontrado")
    const pair = (await ClassificadorAffinity.findOne({ _id: id, companyId: new Types.ObjectId(ctx.companyId) }).lean()) as IClassificadorAffinity | null
    if (!pair) throw new DomainError(404, "Par não encontrado")
    return pair
}

/** Ativar tira o selo "Sugerido pela IA". */
export async function setAffinityActive(ctx: CompanyContext, id: string, ativo: boolean): Promise<AffinityDto[]> {
    await assertCanConfigure(ctx)
    await dbConnect()
    const pair = await findPair(ctx, id)
    if (pair.ativo !== ativo) {
        await ClassificadorAffinity.updateOne({ _id: pair._id }, { $set: { ativo, atualizadoEm: new Date(), ...(ativo ? { sugeridoPorIa: false } : {}) } })
        await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: AFFINITY_AUDIT_ENTITY, entidadeId: id, acao: "ATUALIZAR", antes: { ativo: pair.ativo }, depois: { ativo } })
        await publish(ctx.companyId)
    }
    return listAffinities(ctx)
}

export async function deleteAffinity(ctx: CompanyContext, id: string): Promise<AffinityDto[]> {
    await assertCanConfigure(ctx)
    await dbConnect()
    const pair = await findPair(ctx, id)
    await ClassificadorAffinity.deleteOne({ _id: pair._id })
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: AFFINITY_AUDIT_ENTITY, entidadeId: id, acao: "EXCLUIR", antes: { produtoA: String(pair.produtoA), produtoB: String(pair.produtoB), ativo: pair.ativo, justificativa: pair.justificativa } })
    await publish(ctx.companyId)
    return listAffinities(ctx)
}

/** Pares ativos que valem na indicação: os dois produtos ativos no catálogo. */
export async function activeAffinityPairs(companyId: string, activeProducts: ReadonlySet<string>): Promise<Array<{ produtoA: string; produtoB: string }>> {
    const pairs = (await ClassificadorAffinity.find({ companyId: new Types.ObjectId(companyId), ativo: true }).select("produtoA produtoB").lean()) as Array<{ produtoA: Types.ObjectId; produtoB: Types.ObjectId }>
    return pairs.map((pair) => ({ produtoA: String(pair.produtoA), produtoB: String(pair.produtoB) })).filter((pair) => activeProducts.has(pair.produtoA) && activeProducts.has(pair.produtoB))
}
