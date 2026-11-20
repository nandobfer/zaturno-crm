import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import type { IProposalCategory } from "@/lib/db/models/ProposalCategory"
import { ProposalTemplate, type IProposalTemplate } from "@/lib/db/models/ProposalTemplate"
import { recordAudit } from "@/lib/audit/record"
import { createAuditContext } from "@/lib/db/plugins/audit.plugin"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { loggerFor } from "@/lib/logger"
import { proposalTemplateImageKey } from "@/lib/storage/keys"
import { uploadFile } from "@/lib/storage/s3"
import { branchNames } from "@/features/offers/services/offer-dto"
import { publishCatalogEvent } from "@/features/products/services/catalog-events"
import { productImageUrl } from "@/features/products/services/product-image"
import { PROPOSAL_IMAGE_MAX_BYTES, PROPOSAL_IMAGE_TYPES, PROPOSAL_TEMPLATES_EVENT } from "../constants"
import type { ProposalTemplateInput } from "../schemas"
import type { ProposalTemplateDto, ProposalTemplateListDto } from "../types"
import { assertCategory, categoriesById } from "./proposal-category-service"
import { canEditTemplate, templateReadFilter, templateScope, type TemplateScope } from "./proposal-template-access"

/**
 * Modelos de proposta (Configurações › Vendas): categoria, imagem do topo e texto padrão com
 * variáveis (validade e pagamento são informados em cada proposta). Escopo por filial (ver `proposal-template-access.ts`). Toda mutação é
 * auditada e publicada em tempo real nos canais da empresa (e da filial do modelo).
 */

const notFound = () => new DomainError(404, "Modelo de proposta não encontrado")
const forbidden = () => new DomainError(403, "Você não tem permissão para alterar modelos desta filial. Fale com o gestor da sua filial.", "TEMPLATE_OUT_OF_SCOPE")

export type CategoryLookup = Awaited<ReturnType<typeof categoriesById>>

/** Categoria do modelo; modelo antigo sem categoria fica na primeira (RN-036). */
export const categoryOfTemplate = (template: Pick<IProposalTemplate, "categoryId">, categories: CategoryLookup): IProposalCategory =>
    (template.categoryId && categories.byId.get(String(template.categoryId))) || categories.first

export async function toTemplateDto(template: IProposalTemplate, branches: ReadonlyMap<string, string>, editavel: boolean, categories: CategoryLookup): Promise<ProposalTemplateDto> {
    const filialId = template.filialId ? String(template.filialId) : null
    const category = categoryOfTemplate(template, categories)
    return {
        id: String(template._id),
        nome: template.nome,
        categoryId: String(category._id),
        categoria: { nome: category.nome, titulo: category.titulo, artigo: category.artigo, ordem: category.ordem },
        filialId,
        filialNome: filialId ? (branches.get(filialId) ?? "Filial removida") : null,
        texto: template.texto,
        imagemUrl: await productImageUrl(template.imagem?.key),
        editavel,
        atualizadoEm: template.updatedAt ? new Date(template.updatedAt).toISOString() : null,
        atualizadoPor: template.atualizadoPorNome ?? null,
    }
}

const snapshot = (template: Pick<IProposalTemplate, "nome" | "filialId" | "categoryId" | "texto">) => ({
    nome: template.nome,
    categoryId: template.categoryId ? String(template.categoryId) : null,
    filialId: template.filialId ? String(template.filialId) : null,
    texto: template.texto,
})

async function afterMutation(ctx: CompanyContext, template: Pick<IProposalTemplate, "_id" | "filialId">, acao: string) {
    await publishCatalogEvent(ctx.companyId, PROPOSAL_TEMPLATES_EVENT, { templateId: String(template._id) }, template.filialId ? [template.filialId] : "todas")
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).info({ templateId: String(template._id), acao }, "[proposals] Modelo de proposta alterado")
}

/** Filial informada precisa ser da empresa (nunca confia no id vindo do cliente). */
function assertBranch(filialId: string | null, branches: ReadonlyMap<string, string>) {
    if (filialId && !branches.has(filialId)) throw new DomainError(422, "Filial inválida para esta empresa", "INVALID_BRANCH")
}

async function findEditable(ctx: CompanyContext, templateId: string): Promise<{ template: IProposalTemplate; scope: TemplateScope }> {
    if (!Types.ObjectId.isValid(templateId)) throw notFound()
    const scope = await templateScope(ctx)
    const template = (await ProposalTemplate.findOne({ ...templateReadFilter(ctx, scope), _id: templateId }).lean()) as IProposalTemplate | null
    if (!template) throw notFound()
    if (!canEditTemplate(ctx, scope, template.filialId ? String(template.filialId) : null)) throw forbidden()
    return { template, scope }
}

export async function listProposalTemplates(ctx: CompanyContext): Promise<ProposalTemplateListDto> {
    await dbConnect()
    const scope = await templateScope(ctx)
    const [rows, branches, categories] = await Promise.all([
        ProposalTemplate.find(templateReadFilter(ctx, scope)).sort({ nome: 1 }).lean() as Promise<IProposalTemplate[]>,
        branchNames(ctx.companyId),
        categoriesById(ctx.companyId),
    ])
    const templates = await Promise.all(rows.map((row) => toTemplateDto(row, branches, canEditTemplate(ctx, scope, row.filialId ? String(row.filialId) : null), categories)))
    const editable: ProposalTemplateListDto["filiaisEditaveis"] = []
    if (canEditTemplate(ctx, scope, null)) editable.push({ id: null, nome: "Todas as filiais" })
    for (const [id, nome] of [...branches].sort((a, b) => a[1].localeCompare(b[1], "pt-BR"))) {
        if (canEditTemplate(ctx, scope, id)) editable.push({ id, nome })
    }
    return { templates, filiaisEditaveis: editable }
}

export async function createProposalTemplate(ctx: CompanyContext, input: ProposalTemplateInput): Promise<ProposalTemplateDto> {
    await dbConnect()
    const [scope, branches] = await Promise.all([templateScope(ctx), branchNames(ctx.companyId)])
    assertBranch(input.filialId, branches)
    if (!canEditTemplate(ctx, scope, input.filialId)) throw forbidden()
    await assertCategory(ctx, input.categoryId)
    const created = new ProposalTemplate({ companyId: ctx.companyId, ...input, filialId: input.filialId, imagem: null, atualizadoPorNome: ctx.auth.user.nome ?? null })
    created.set("_auditContext", createAuditContext(ctx.auth.authId))
    await created.save()
    const template = created.toObject() as IProposalTemplate
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: "ModeloProposta", entidadeId: String(template._id), acao: "CRIAR", depois: snapshot(template) })
    await afterMutation(ctx, template, "CRIAR")
    return toTemplateDto(template, branches, true, await categoriesById(ctx.companyId))
}

export async function updateProposalTemplate(ctx: CompanyContext, templateId: string, input: ProposalTemplateInput): Promise<ProposalTemplateDto> {
    await dbConnect()
    const { template: current, scope } = await findEditable(ctx, templateId)
    const branches = await branchNames(ctx.companyId)
    assertBranch(input.filialId, branches)
    // Mudar a filial também exige poder editar a filial de destino.
    if (!canEditTemplate(ctx, scope, input.filialId)) throw forbidden()
    await assertCategory(ctx, input.categoryId)
    const updated = (await ProposalTemplate.findOneAndUpdate(
        { _id: current._id, companyId: ctx.companyId },
        { $set: { ...input, atualizadoPorNome: ctx.auth.user.nome ?? null }, _auditContext: createAuditContext(ctx.auth.authId) },
        { returnDocument: "after" },
    ).lean()) as IProposalTemplate
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: "ModeloProposta", entidadeId: templateId, acao: "ATUALIZAR", antes: snapshot(current), depois: snapshot(updated) })
    await afterMutation(ctx, updated, "ATUALIZAR")
    return toTemplateDto(updated, branches, true, await categoriesById(ctx.companyId))
}

/** Excluir não afeta propostas já emitidas (elas guardam o texto e o PDF). */
export async function removeProposalTemplate(ctx: CompanyContext, templateId: string): Promise<void> {
    await dbConnect()
    const { template } = await findEditable(ctx, templateId)
    await ProposalTemplate.deleteOne({ _id: template._id, companyId: ctx.companyId })
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: "ModeloProposta", entidadeId: templateId, acao: "EXCLUIR", antes: snapshot(template) })
    await afterMutation(ctx, template, "EXCLUIR")
}

/** Imagem do topo (PNG/JPG até 2 MB) no S3, com chave prefixada pela empresa. */
export async function uploadProposalTemplateImage(ctx: CompanyContext, templateId: string, file: File): Promise<ProposalTemplateDto> {
    await dbConnect()
    const { template } = await findEditable(ctx, templateId)
    const extension = PROPOSAL_IMAGE_TYPES[file.type]
    if (!extension) throw new DomainError(400, "Formato não suportado: envie PNG ou JPG.", "INVALID_IMAGE")
    if (file.size > PROPOSAL_IMAGE_MAX_BYTES) throw new DomainError(400, "A imagem deve ter no máximo 2 MB.", "INVALID_IMAGE")
    const key = proposalTemplateImageKey(ctx.companyId, templateId, extension)
    try {
        await uploadFile(key, Buffer.from(await file.arrayBuffer()), file.type)
    } catch (error) {
        loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).error({ err: error, templateId }, "[proposals] Falha ao guardar a imagem do modelo")
        throw new DomainError(503, "Não foi possível guardar a imagem agora. Tente de novo em instantes; se continuar, avise o administrador.", "TEMPLATE_IMAGE_UNAVAILABLE")
    }
    return setImage(ctx, template, { key, contentType: file.type, atualizadoEm: new Date() })
}

export async function removeProposalTemplateImage(ctx: CompanyContext, templateId: string): Promise<ProposalTemplateDto> {
    await dbConnect()
    const { template } = await findEditable(ctx, templateId)
    return setImage(ctx, template, null)
}

async function setImage(ctx: CompanyContext, template: IProposalTemplate, imagem: IProposalTemplate["imagem"]): Promise<ProposalTemplateDto> {
    const updated = (await ProposalTemplate.findOneAndUpdate(
        { _id: template._id, companyId: ctx.companyId },
        { $set: { imagem, atualizadoPorNome: ctx.auth.user.nome ?? null }, _auditContext: createAuditContext(ctx.auth.authId) },
        { returnDocument: "after" },
    ).lean()) as IProposalTemplate
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: "ModeloProposta", entidadeId: String(template._id), acao: "ATUALIZAR", antes: { imagem: template.imagem?.key ?? null }, depois: { imagem: imagem?.key ?? null } })
    await afterMutation(ctx, updated, "IMAGEM")
    return toTemplateDto(updated, await branchNames(ctx.companyId), true, await categoriesById(ctx.companyId))
}
