import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Company, type ICompany } from "@/lib/db/models/Company"
import { Branch } from "@/lib/db/models/Branch"
import { countUsersByCompany } from "@/features/users/services/account-admin"
import { createAuditContext } from "@/lib/db/plugins/audit.plugin"
import { recordAudit } from "@/lib/audit/record"
import { diffSnapshots } from "@/lib/db/utils/auditSnapshot"
import { DomainError } from "@/lib/auth/company-route"
import { companyCoverKey, companyLogoKey, getCompanyLogoUrl } from "@/lib/companies/logo"
import { COVER_MAX_BYTES, COVER_TYPE_MESSAGE, COVER_TYPES, DEFAULT_COMPANY_ICON, type CompanyIcon, type CompanyMenu } from "@/lib/companies/identity"
import { uploadFile } from "@/lib/storage/s3"
import { loggerFor } from "@/lib/logger"
import { LOGO_MAX_BYTES, LOGO_TYPES, type CompanyInput, type CompanyUpdate, type CoverFocus } from "../schemas"
import { publishCompanyIdentityUpdated } from "./company-events"
import type { CompanyDto } from "../types"

/**
 * Cadastro de empresas (coleção global). Regras:
 * - slug único e não reservado; trocar o slug é auditado;
 * - existe exatamente UMA empresa de entrada (recebe os contatos não identificados): a primeira
 *   empresa nasce de entrada; marcar outra desmarca a anterior; não se desmarca a atual sem
 *   escolher outra;
 * - a filial de entrada precisa pertencer à empresa;
 * - identidade (#189): mudar cor, logo, nome, descrição, ícone, capa ou fundo do menu é auditado e avisa em
 *   tempo real o hub e o seletor de CRM de quem tem acesso.
 */

export interface Actor {
    userId: string
    authId: string
}

type CompanyLean = ICompany

function snapshot(company: CompanyLean) {
    return {
        nome: company.nome,
        slug: company.slug,
        ativa: company.ativa,
        corPrimaria: company.cores?.primaria,
        corSecundaria: company.cores?.secundaria ?? null,
        entrada: company.entrada,
        filialEntradaId: company.filialEntradaId ? String(company.filialEntradaId) : null,
        descricao: company.descricao ?? "",
        icone: company.icone ?? DEFAULT_COMPANY_ICON,
        menu: company.menu ?? "marca",
    }
}

/** Campos que o hub e o seletor de CRM mostram: mudou algum, avisa em tempo real. */
const IDENTITY_FIELDS = ["nome", "corPrimaria", "descricao", "icone", "menu"] as const

async function toDto(company: CompanyLean, counts?: { filiais: number; usuarios: number }): Promise<CompanyDto> {
    const id = String(company._id)
    const [filiaisCount, usuariosCount] = counts
        ? [counts.filiais, counts.usuarios]
        : await Promise.all([Branch.countDocuments({ companyId: id }), countUsersByCompany().then((counts) => counts.get(id) ?? 0)])
    return {
        id,
        slug: company.slug,
        nome: company.nome,
        ativa: company.ativa,
        corPrimaria: company.cores?.primaria ?? "#0B57C4",
        corSecundaria: company.cores?.secundaria ?? null,
        entrada: company.entrada === true,
        filialEntradaId: company.filialEntradaId ? String(company.filialEntradaId) : null,
        logoUrl: await getCompanyLogoUrl(company.logo?.key),
        descricao: company.descricao ?? "",
        icone: (company.icone ?? DEFAULT_COMPANY_ICON) as CompanyIcon,
        menu: (company.menu ?? "marca") as CompanyMenu,
        capa: await coverDto(company),
        filiaisCount,
        usuariosCount,
    }
}

async function coverDto(company: CompanyLean): Promise<CompanyDto["capa"]> {
    const url = await getCompanyLogoUrl(company.capa?.key)
    return url && company.capa ? { url, focoX: company.capa.focoX ?? 50, focoY: company.capa.focoY ?? 50 } : null
}

export async function listCompanies(): Promise<CompanyDto[]> {
    await dbConnect()
    const companies = await Company.find({}).sort({ nome: 1 }).lean()
    const ids = companies.map((company) => company._id)
    const [branchCounts, users] = await Promise.all([
        Branch.aggregate<{ _id: Types.ObjectId; n: number }>([{ $match: { companyId: { $in: ids } } }, { $group: { _id: "$companyId", n: { $sum: 1 } } }]),
        countUsersByCompany(),
    ])
    const branches = new Map(branchCounts.map((row) => [String(row._id), row.n]))
    return Promise.all(
        companies.map((company) =>
            toDto(company, { filiais: branches.get(String(company._id)) ?? 0, usuarios: users.get(String(company._id)) ?? 0 }),
        ),
    )
}

async function findCompanyOr404(id: string): Promise<CompanyLean> {
    if (!Types.ObjectId.isValid(id)) throw new DomainError(404, "Empresa não encontrada")
    await dbConnect()
    const company = await Company.findById(id).lean()
    if (!company) throw new DomainError(404, "Empresa não encontrada")
    return company
}

export async function getCompany(id: string): Promise<CompanyDto> {
    return toDto(await findCompanyOr404(id))
}

async function assertSlugAvailable(slug: string, exceptId?: string) {
    const existing = await Company.findOne({ slug, ...(exceptId ? { _id: { $ne: exceptId } } : {}) }).lean()
    if (existing) throw new DomainError(409, "Este identificador já está em uso por outra empresa", "SLUG_TAKEN")
}

async function assertBranchOfCompany(branchId: string | null | undefined, companyId: string) {
    if (!branchId) return
    const ok = Types.ObjectId.isValid(branchId) && (await Branch.exists({ _id: branchId, companyId }))
    if (!ok) throw new DomainError(400, "A filial de entrada precisa ser uma filial desta empresa", "INVALID_BRANCH")
}

function isDuplicateKey(error: unknown): boolean {
    return typeof error === "object" && error !== null && (error as { code?: number }).code === 11000
}

/** Garante a empresa de entrada única: desmarca as demais. */
async function setAsEntry(companyId: string, actor: Actor) {
    await Company.updateMany(
        { _id: { $ne: companyId }, entrada: true },
        { $set: { entrada: false, filialEntradaId: null }, _auditContext: createAuditContext(actor.authId) },
    )
}

export async function createCompany(input: CompanyInput, actor: Actor): Promise<CompanyDto> {
    await dbConnect()
    await assertSlugAvailable(input.slug)
    const isFirst = (await Company.estimatedDocumentCount()) === 0
    const entrada = isFirst || input.entrada

    const company = new Company({
        slug: input.slug,
        nome: input.nome,
        ativa: input.ativa,
        cores: { primaria: input.corPrimaria ?? "#0B57C4", secundaria: input.corSecundaria ?? null },
        descricao: input.descricao ?? "",
        icone: input.icone ?? DEFAULT_COMPANY_ICON,
        menu: input.menu ?? "marca",
        entrada,
        filialEntradaId: null,
    })
    company.set("_auditContext", createAuditContext(actor.authId))
    try {
        await company.save()
    } catch (error) {
        if (isDuplicateKey(error)) throw new DomainError(409, "Este identificador já está em uso por outra empresa", "SLUG_TAKEN")
        throw error
    }
    if (entrada) await setAsEntry(String(company._id), actor)

    const created = company.toObject() as CompanyLean
    await recordAudit({ companyId: company._id, userId: actor.userId, authId: actor.authId, entidade: "Empresa", entidadeId: String(company._id), acao: "CRIAR", depois: snapshot(created) })
    loggerFor({ companyId: String(company._id), userId: actor.userId }).info({ slug: input.slug }, "Empresa criada")
    return toDto(created, { filiais: 0, usuarios: 0 })
}

export async function updateCompany(id: string, input: CompanyUpdate, actor: Actor): Promise<CompanyDto> {
    const current = await findCompanyOr404(id)
    if (input.slug !== undefined && input.slug !== current.slug) await assertSlugAvailable(input.slug, id)
    if (input.entrada === false && current.entrada) {
        throw new DomainError(409, "Escolha outra empresa como empresa de entrada antes de desmarcar esta", "ENTRY_REQUIRED")
    }
    await assertBranchOfCompany(input.filialEntradaId, id)

    const $set: Record<string, unknown> = {}
    if (input.nome !== undefined) $set.nome = input.nome
    if (input.slug !== undefined) $set.slug = input.slug
    if (input.ativa !== undefined) $set.ativa = input.ativa
    if (input.corPrimaria !== undefined) $set["cores.primaria"] = input.corPrimaria
    if (input.corSecundaria !== undefined) $set["cores.secundaria"] = input.corSecundaria
    if (input.entrada !== undefined) $set.entrada = input.entrada
    if (input.filialEntradaId !== undefined) $set.filialEntradaId = input.filialEntradaId
    if (input.descricao !== undefined) $set.descricao = input.descricao
    if (input.icone !== undefined) $set.icone = input.icone
    if (input.menu !== undefined) $set.menu = input.menu

    let updated: CompanyLean | null
    try {
        updated = await Company.findOneAndUpdate({ _id: id }, { $set, _auditContext: createAuditContext(actor.authId) }, { returnDocument: "after" }).lean()
    } catch (error) {
        if (isDuplicateKey(error)) throw new DomainError(409, "Este identificador já está em uso por outra empresa", "SLUG_TAKEN")
        throw error
    }
    if (!updated) throw new DomainError(404, "Empresa não encontrada")
    if (input.entrada === true && !current.entrada) await setAsEntry(id, actor)

    const { antes, depois } = diffSnapshots(snapshot(current), snapshot(updated))
    if (Object.keys(depois).length > 0) {
        await recordAudit({ companyId: id, userId: actor.userId, authId: actor.authId, entidade: "Empresa", entidadeId: id, acao: "ATUALIZAR", antes, depois })
    }
    if (IDENTITY_FIELDS.some((field) => field in depois)) await publishCompanyIdentityUpdated(id)
    return toDto(updated)
}

export async function uploadCompanyLogo(id: string, file: File, actor: Actor): Promise<CompanyDto> {
    const current = await findCompanyOr404(id)
    const extension = LOGO_TYPES[file.type]
    if (!extension) throw new DomainError(400, "Formato não suportado: envie PNG, JPG, SVG ou WEBP", "INVALID_LOGO")
    if (file.size > LOGO_MAX_BYTES) throw new DomainError(400, "O logo deve ter no máximo 1 MB", "INVALID_LOGO")

    const key = companyLogoKey(id, extension)
    await uploadFile(key, Buffer.from(await file.arrayBuffer()), file.type)
    const updated = await Company.findOneAndUpdate(
        { _id: id },
        { $set: { logo: { key, contentType: file.type, atualizadoEm: new Date() } }, _auditContext: createAuditContext(actor.authId) },
        { returnDocument: "after" },
    ).lean()
    await recordAudit({
        companyId: id,
        userId: actor.userId,
        authId: actor.authId,
        entidade: "Empresa",
        entidadeId: id,
        acao: "ATUALIZAR",
        antes: { logo: current.logo?.key ?? null },
        depois: { logo: key },
    })
    await publishCompanyIdentityUpdated(id)
    return toDto(updated!)
}

async function saveCover(id: string, capa: Record<string, unknown> | null, antes: Record<string, unknown>, depois: Record<string, unknown>, actor: Actor) {
    const updated = await Company.findOneAndUpdate({ _id: id }, { $set: { capa }, _auditContext: createAuditContext(actor.authId) }, { returnDocument: "after" }).lean()
    if (!updated) throw new DomainError(404, "Empresa não encontrada")
    await recordAudit({ companyId: id, userId: actor.userId, authId: actor.authId, entidade: "Empresa", entidadeId: id, acao: "ATUALIZAR", antes, depois })
    await publishCompanyIdentityUpdated(id)
    return toDto(updated)
}

/**
 * Capa do cartão do hub (JPG/PNG/WebP até 2 MB) com o enquadramento escolhido. As medidas mínimas (1200 × 400)
 * são conferidas no navegador antes do envio.
 */
export async function uploadCompanyCover(id: string, file: File, focus: CoverFocus, actor: Actor): Promise<CompanyDto> {
    const current = await findCompanyOr404(id)
    const extension = COVER_TYPES[file.type]
    if (!extension || file.size > COVER_MAX_BYTES) throw new DomainError(400, COVER_TYPE_MESSAGE, "INVALID_COVER")
    const key = companyCoverKey(id, extension)
    await uploadFile(key, Buffer.from(await file.arrayBuffer()), file.type)
    const capa = { key, contentType: file.type, atualizadoEm: new Date(), ...focus }
    return saveCover(id, capa, { capa: current.capa?.key ?? null }, { capa: key, ...focus }, actor)
}

/** Reenquadra a capa atual. */
export async function updateCompanyCoverFocus(id: string, focus: CoverFocus, actor: Actor): Promise<CompanyDto> {
    const current = await findCompanyOr404(id)
    if (!current.capa) throw new DomainError(404, "A empresa não tem capa", "NO_COVER")
    const before = { focoX: current.capa.focoX ?? 50, focoY: current.capa.focoY ?? 50 }
    return saveCover(id, { ...current.capa, ...focus }, before, focus, actor)
}

/** Remove a capa: o cartão volta a usar a cor da marca. */
// ponytail: o arquivo antigo fica no storage (como no logo); limpar quando houver rotina de órfãos.
export async function removeCompanyCover(id: string, actor: Actor): Promise<CompanyDto> {
    const current = await findCompanyOr404(id)
    if (!current.capa) return toDto(current)
    return saveCover(id, null, { capa: current.capa.key }, { capa: null }, actor)
}
