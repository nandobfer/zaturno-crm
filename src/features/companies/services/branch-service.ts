import { assertCanAdd, notifyTotalChanged } from "@/features/company-plan/services/plan-limits"
import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Branch, type IBranch } from "@/lib/db/models/Branch"
import { Company } from "@/lib/db/models/Company"
import { createAuditContext } from "@/lib/db/plugins/audit.plugin"
import { recordAudit } from "@/lib/audit/record"
import { diffSnapshots } from "@/lib/db/utils/auditSnapshot"
import { DomainError } from "@/lib/auth/company-route"
import type { BranchData } from "../schemas"
import type { BranchDto } from "../types"
import type { Actor } from "./company-service"
import { assertBranchRegion, regionNames } from "./region-service"

/** Filiais de uma empresa: código único POR EMPRESA (maiúsculo). */

function toDto(branch: IBranch, regions: Map<string, string>): BranchDto {
    const regionalId = branch.regionalId ? String(branch.regionalId) : null
    return {
        id: String(branch._id),
        companyId: String(branch.companyId),
        codigo: branch.codigo,
        nome: branch.nome,
        cidade: branch.cidade ?? "",
        uf: branch.uf,
        regionalId,
        regional: regionalId ? regions.get(regionalId) ?? null : null,
        endereco: branch.endereco ?? "",
        latitude: branch.latitude ?? null,
        longitude: branch.longitude ?? null,
        ativa: branch.ativa,
    }
}

const snapshot = (branch: IBranch) => ({
    codigo: branch.codigo,
    nome: branch.nome,
    cidade: branch.cidade,
    uf: branch.uf,
    regionalId: branch.regionalId ? String(branch.regionalId) : null,
    endereco: branch.endereco ?? "",
    latitude: branch.latitude ?? null,
    longitude: branch.longitude ?? null,
    ativa: branch.ativa,
})

export async function assertCompany(companyId: string) {
    if (!Types.ObjectId.isValid(companyId)) throw new DomainError(404, "Empresa não encontrada")
    await dbConnect()
    if (!(await Company.exists({ _id: companyId }))) throw new DomainError(404, "Empresa não encontrada")
}

function duplicate(error: unknown): boolean {
    return typeof error === "object" && error !== null && (error as { code?: number }).code === 11000
}

export async function listBranches(companyId: string): Promise<BranchDto[]> {
    await assertCompany(companyId)
    const [branches, regions] = await Promise.all([Branch.find({ companyId }).sort({ codigo: 1 }).lean(), regionNames(companyId)])
    return branches.map((branch) => toDto(branch, regions))
}

export async function createBranch(companyId: string, input: BranchData, actor: Actor): Promise<BranchDto> {
    await assertCompany(companyId)
    if (await Branch.exists({ companyId, codigo: input.codigo })) {
        throw new DomainError(409, `Já existe uma filial com o código ${input.codigo} nesta empresa`, "BRANCH_CODE_TAKEN")
    }
    await assertBranchRegion(companyId, input.regionalId)
    // Limite de filiais do plano: só as ativas contam (ZC-12, decisão do dono).
    if (input.ativa !== false) await assertCanAdd(companyId, "filiais")
    const branch = new Branch({ ...input, companyId })
    branch.set("_auditContext", createAuditContext(actor.authId))
    try {
        await branch.save()
    } catch (error) {
        if (duplicate(error)) throw new DomainError(409, `Já existe uma filial com o código ${input.codigo} nesta empresa`, "BRANCH_CODE_TAKEN")
        throw error
    }
    const created = branch.toObject() as IBranch
    await recordAudit({ companyId, userId: actor.userId, authId: actor.authId, entidade: "Filial", entidadeId: String(branch._id), acao: "CRIAR", depois: snapshot(created) })
    if (created.ativa !== false) notifyTotalChanged(companyId, "filiais")
    return toDto(created, await regionNames(companyId))
}

export async function updateBranch(companyId: string, branchId: string, input: Partial<BranchData>, actor: Actor): Promise<BranchDto> {
    await assertCompany(companyId)
    if (!Types.ObjectId.isValid(branchId)) throw new DomainError(404, "Filial não encontrada")
    const current = await Branch.findOne({ _id: branchId, companyId }).lean()
    if (!current) throw new DomainError(404, "Filial não encontrada")
    if (input.codigo && input.codigo !== current.codigo && (await Branch.exists({ companyId, codigo: input.codigo }))) {
        throw new DomainError(409, `Já existe uma filial com o código ${input.codigo} nesta empresa`, "BRANCH_CODE_TAKEN")
    }
    const currentRegion = current.regionalId ? String(current.regionalId) : null
    if (input.regionalId !== undefined && input.regionalId !== currentRegion) await assertBranchRegion(companyId, input.regionalId)
    // Reativar uma filial passa pelo limite do plano; inativar libera a vaga (ZC-12).
    const reactivating = input.ativa === true && current.ativa === false
    if (reactivating) await assertCanAdd(companyId, "filiais")
    const updated = await Branch.findOneAndUpdate(
        { _id: branchId, companyId },
        { $set: input, _auditContext: createAuditContext(actor.authId) },
        { returnDocument: "after" },
    ).lean()
    const { antes, depois } = diffSnapshots(snapshot(current), snapshot(updated!))
    if (Object.keys(depois).length > 0) {
        await recordAudit({ companyId, userId: actor.userId, authId: actor.authId, entidade: "Filial", entidadeId: branchId, acao: "ATUALIZAR", antes, depois })
    }
    if (input.ativa !== undefined && input.ativa !== current.ativa) notifyTotalChanged(companyId, "filiais")
    return toDto(updated!, await regionNames(companyId))
}
