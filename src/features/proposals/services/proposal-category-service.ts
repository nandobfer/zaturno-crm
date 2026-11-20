import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { ProposalCategory, type IProposalCategory } from "@/lib/db/models/ProposalCategory"
import { ProposalTemplate } from "@/lib/db/models/ProposalTemplate"
import { recordAudit } from "@/lib/audit/record"
import { createAuditContext } from "@/lib/db/plugins/audit.plugin"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { normalizeSearch } from "@/features/clients/utils/search"
import { publishCatalogEvent } from "@/features/products/services/catalog-events"
import { DEFAULT_CATEGORY, PROPOSAL_TEMPLATES_EVENT } from "../constants"
import type { ProposalCategoryInput } from "../schemas"
import type { ProposalCategoryDto, ProposalCategoryListDto } from "../types"
import { canEditTemplate, templateScope } from "./proposal-template-access"

/**
 * Categorias dos modelos de proposta (RN-036, RN-037): toda empresa tem ao menos uma ("Propostas"
 * é criada quando não há nenhuma). Criar, renomear e excluir exige editar modelos com escopo
 * GLOBAL; o nome é único na empresa sem diferença de acento e maiúsculas; categoria com modelos e a
 * última categoria não são excluídas. Renomear não muda as propostas já geradas (elas congelam a
 * categoria).
 */

const notFound = () => new DomainError(404, "Categoria não encontrada")

export const categoryKey = (nome: string) => normalizeSearch(nome).replace(/\s+/g, " ").trim()

/** Categorias da empresa na ordem de exibição; cria "Propostas" se não houver nenhuma. */
export async function ensureDefaultCategory(companyId: string): Promise<IProposalCategory[]> {
    const rows = (await ProposalCategory.find({ companyId }).sort({ ordem: 1, nome: 1 }).lean()) as IProposalCategory[]
    if (rows.length > 0) return rows
    await ProposalCategory.updateOne(
        { companyId, nomeNormalizado: categoryKey(DEFAULT_CATEGORY.nome) },
        { $setOnInsert: { companyId, nome: DEFAULT_CATEGORY.nome, nomeNormalizado: categoryKey(DEFAULT_CATEGORY.nome), titulo: DEFAULT_CATEGORY.titulo, artigo: DEFAULT_CATEGORY.artigo, ordem: 0 } },
        { upsert: true },
    )
    return (await ProposalCategory.find({ companyId }).sort({ ordem: 1, nome: 1 }).lean()) as IProposalCategory[]
}

export function toCategoryDto(category: IProposalCategory, modelos = 0): ProposalCategoryDto {
    return { id: String(category._id), nome: category.nome, titulo: category.titulo, artigo: category.artigo, ordem: category.ordem, modelos }
}

/** Quem gerencia categorias: editar modelos com escopo global (MSG-048). */
async function assertManager(ctx: CompanyContext) {
    const scope = await templateScope(ctx)
    if (!canEditTemplate(ctx, scope, null)) throw new DomainError(403, "Só quem gerencia os modelos de todas as filiais altera as categorias.", "CATEGORY_FORBIDDEN")
}

async function templateCounts(companyId: string): Promise<Map<string, number>> {
    const rows = (await ProposalTemplate.aggregate([{ $match: { companyId: new Types.ObjectId(companyId) } }, { $group: { _id: "$categoryId", n: { $sum: 1 } } }])) as Array<{ _id: Types.ObjectId | null; n: number }>
    return new Map(rows.map((row) => [String(row._id), row.n]))
}

export async function listProposalCategories(ctx: CompanyContext): Promise<ProposalCategoryListDto> {
    await dbConnect()
    const [rows, counts, scope] = await Promise.all([ensureDefaultCategory(ctx.companyId), templateCounts(ctx.companyId), templateScope(ctx)])
    return { categorias: rows.map((row) => toCategoryDto(row, counts.get(String(row._id)) ?? 0)), podeGerenciar: canEditTemplate(ctx, scope, null) }
}

async function assertUniqueName(ctx: CompanyContext, nome: string, exceptId?: Types.ObjectId) {
    const filter: Record<string, unknown> = { companyId: ctx.companyId, nomeNormalizado: categoryKey(nome) }
    if (exceptId) filter._id = { $ne: exceptId }
    if (await ProposalCategory.exists(filter)) throw new DomainError(422, `Já existe a categoria "${nome}".`, "CATEGORY_DUPLICATED", { field: "nome" })
}

async function afterMutation(ctx: CompanyContext, categoryId: string) {
    await publishCatalogEvent(ctx.companyId, PROPOSAL_TEMPLATES_EVENT, { categoryId }, "todas")
}

export async function createProposalCategory(ctx: CompanyContext, input: ProposalCategoryInput): Promise<ProposalCategoryDto> {
    await dbConnect()
    await assertManager(ctx)
    await ensureDefaultCategory(ctx.companyId)
    await assertUniqueName(ctx, input.nome)
    const last = (await ProposalCategory.findOne({ companyId: ctx.companyId }).sort({ ordem: -1 }).select("ordem").lean()) as Pick<IProposalCategory, "ordem"> | null
    const created = new ProposalCategory({ companyId: ctx.companyId, ...input, nomeNormalizado: categoryKey(input.nome), ordem: (last?.ordem ?? 0) + 1 })
    created.set("_auditContext", createAuditContext(ctx.auth.authId))
    await created.save()
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: "CategoriaProposta", entidadeId: String(created._id), acao: "CRIAR", depois: input })
    await afterMutation(ctx, String(created._id))
    return toCategoryDto(created.toObject() as IProposalCategory)
}

async function findCategory(ctx: CompanyContext, categoryId: string): Promise<IProposalCategory> {
    if (!Types.ObjectId.isValid(categoryId)) throw notFound()
    const category = (await ProposalCategory.findOne({ _id: categoryId, companyId: ctx.companyId }).lean()) as IProposalCategory | null
    if (!category) throw notFound()
    return category
}

export async function updateProposalCategory(ctx: CompanyContext, categoryId: string, input: ProposalCategoryInput): Promise<ProposalCategoryDto> {
    await dbConnect()
    await assertManager(ctx)
    const current = await findCategory(ctx, categoryId)
    await assertUniqueName(ctx, input.nome, current._id)
    const updated = (await ProposalCategory.findOneAndUpdate(
        { _id: current._id, companyId: ctx.companyId },
        { $set: { ...input, nomeNormalizado: categoryKey(input.nome) }, _auditContext: createAuditContext(ctx.auth.authId) },
        { returnDocument: "after" },
    ).lean()) as IProposalCategory
    await recordAudit({
        companyId: ctx.companyId,
        userId: ctx.auth.userId,
        authId: ctx.auth.authId,
        entidade: "CategoriaProposta",
        entidadeId: categoryId,
        acao: "ATUALIZAR",
        antes: { nome: current.nome, titulo: current.titulo, artigo: current.artigo },
        depois: input,
    })
    await afterMutation(ctx, categoryId)
    const counts = await templateCounts(ctx.companyId)
    return toCategoryDto(updated, counts.get(categoryId) ?? 0)
}

/** Só categoria vazia e nunca a última (MSG-039, MSG-040). */
export async function removeProposalCategory(ctx: CompanyContext, categoryId: string): Promise<void> {
    await dbConnect()
    await assertManager(ctx)
    const current = await findCategory(ctx, categoryId)
    if (await ProposalTemplate.exists({ companyId: ctx.companyId, categoryId: current._id })) {
        throw new DomainError(409, `Mova os modelos de "${current.nome}" para outra categoria antes de excluí-la.`, "CATEGORY_HAS_TEMPLATES")
    }
    if ((await ProposalCategory.countDocuments({ companyId: ctx.companyId })) <= 1) throw new DomainError(409, "A empresa precisa de ao menos uma categoria.", "CATEGORY_LAST")
    await ProposalCategory.deleteOne({ _id: current._id, companyId: ctx.companyId })
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: "CategoriaProposta", entidadeId: categoryId, acao: "EXCLUIR", antes: { nome: current.nome, titulo: current.titulo, artigo: current.artigo } })
    await afterMutation(ctx, categoryId)
}

/** Categoria válida da empresa para um modelo (o id do cliente nunca é confiado). */
export async function assertCategory(ctx: CompanyContext, categoryId: string): Promise<IProposalCategory> {
    if (!Types.ObjectId.isValid(categoryId)) throw new DomainError(422, "Escolha a categoria.", "CATEGORY_REQUIRED", { field: "categoryId" })
    const category = (await ProposalCategory.findOne({ _id: categoryId, companyId: ctx.companyId }).lean()) as IProposalCategory | null
    if (!category) throw new DomainError(422, "Escolha a categoria.", "CATEGORY_REQUIRED", { field: "categoryId" })
    return category
}

/** Mapa id → categoria, com a 1ª categoria para modelos antigos sem categoria. */
export async function categoriesById(companyId: string): Promise<{ byId: Map<string, IProposalCategory>; first: IProposalCategory }> {
    const rows = await ensureDefaultCategory(companyId)
    return { byId: new Map(rows.map((row) => [String(row._id), row])), first: rows[0]! }
}
