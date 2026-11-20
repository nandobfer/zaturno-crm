import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Branch } from "@/lib/db/models/Branch"
import { Company } from "@/lib/db/models/Company"
import { Region, type IRegion } from "@/lib/db/models/Region"
import { createAuditContext } from "@/lib/db/plugins/audit.plugin"
import { recordAudit } from "@/lib/audit/record"
import { diffSnapshots } from "@/lib/db/utils/auditSnapshot"
import { DomainError } from "@/lib/auth/company-route"
import type { RegionData } from "../schemas"
import type { RegionDto } from "../types"
import type { Actor } from "./company-service"

/** Regionais de uma empresa: código e nome únicos POR EMPRESA. Sem exclusão (só desativar). */

function toDto(region: IRegion, filiaisCount: number): RegionDto {
    return {
        id: String(region._id),
        companyId: String(region.companyId),
        codigo: region.codigo,
        nome: region.nome,
        ativa: region.ativa,
        filiaisCount,
    }
}

const snapshot = (region: IRegion) => ({ codigo: region.codigo, nome: region.nome, ativa: region.ativa })

async function assertCompany(companyId: string) {
    if (!Types.ObjectId.isValid(companyId)) throw new DomainError(404, "Empresa não encontrada")
    await dbConnect()
    if (!(await Company.exists({ _id: companyId }))) throw new DomainError(404, "Empresa não encontrada")
}

async function assertUnique(companyId: string, input: Partial<RegionData>, exceptId?: string) {
    const exceptSelf = exceptId ? { _id: { $ne: exceptId } } : {}
    if (input.codigo && (await Region.exists({ companyId, codigo: input.codigo, ...exceptSelf }))) {
        throw new DomainError(409, `Já existe uma regional com o código ${input.codigo} nesta empresa`, "REGION_CODE_TAKEN")
    }
    if (input.nome && (await Region.exists({ companyId, nome: input.nome, ...exceptSelf }))) {
        throw new DomainError(409, `Já existe uma regional chamada ${input.nome} nesta empresa`, "REGION_NAME_TAKEN")
    }
}

function duplicate(error: unknown): boolean {
    return typeof error === "object" && error !== null && (error as { code?: number }).code === 11000
}

const DUPLICATE = new DomainError(409, "Já existe uma regional com este código ou nome nesta empresa", "REGION_TAKEN")

async function countBranches(companyId: string): Promise<Map<string, number>> {
    const rows = await Branch.aggregate<{ _id: Types.ObjectId; total: number }>([
        { $match: { companyId: new Types.ObjectId(companyId), regionalId: { $ne: null } } },
        { $group: { _id: "$regionalId", total: { $sum: 1 } } },
    ])
    return new Map(rows.map((row) => [String(row._id), row.total]))
}

export async function listRegions(companyId: string): Promise<RegionDto[]> {
    await assertCompany(companyId)
    const [regions, counts] = await Promise.all([Region.find({ companyId }).sort({ codigo: 1 }).lean(), countBranches(companyId)])
    return regions.map((region) => toDto(region, counts.get(String(region._id)) ?? 0))
}

export async function createRegion(companyId: string, input: RegionData, actor: Actor): Promise<RegionDto> {
    await assertCompany(companyId)
    await assertUnique(companyId, input)
    const region = new Region({ ...input, companyId })
    region.set("_auditContext", createAuditContext(actor.authId))
    try {
        await region.save()
    } catch (error) {
        if (duplicate(error)) throw DUPLICATE
        throw error
    }
    const created = region.toObject() as IRegion
    await recordAudit({ companyId, userId: actor.userId, authId: actor.authId, entidade: "Regional", entidadeId: String(region._id), acao: "CRIAR", depois: snapshot(created) })
    return toDto(created, 0)
}

export async function updateRegion(companyId: string, regionId: string, input: Partial<RegionData>, actor: Actor): Promise<RegionDto> {
    await assertCompany(companyId)
    if (!Types.ObjectId.isValid(regionId)) throw new DomainError(404, "Regional não encontrada")
    const current = await Region.findOne({ _id: regionId, companyId }).lean()
    if (!current) throw new DomainError(404, "Regional não encontrada")
    await assertUnique(companyId, input, regionId)
    let updated: IRegion | null
    try {
        updated = await Region.findOneAndUpdate(
            { _id: regionId, companyId },
            { $set: input, _auditContext: createAuditContext(actor.authId) },
            { returnDocument: "after" },
        ).lean()
    } catch (error) {
        if (duplicate(error)) throw DUPLICATE
        throw error
    }
    const { antes, depois } = diffSnapshots(snapshot(current), snapshot(updated!))
    if (Object.keys(depois).length > 0) {
        await recordAudit({ companyId, userId: actor.userId, authId: actor.authId, entidade: "Regional", entidadeId: regionId, acao: "ATUALIZAR", antes, depois })
    }
    const filiaisCount = await Branch.countDocuments({ companyId, regionalId: regionId })
    return toDto(updated!, filiaisCount)
}

/** Nomes das regionais da empresa por id (exibição de filiais e dashboard). */
export async function regionNames(companyId: string): Promise<Map<string, string>> {
    await dbConnect()
    const regions = await Region.find({ companyId }).select("_id nome").lean()
    return new Map(regions.map((region) => [String(region._id), region.nome]))
}

/** Regional informada na filial precisa ser da MESMA empresa e estar ativa. */
export async function assertBranchRegion(companyId: string, regionalId: string | null | undefined): Promise<void> {
    if (!regionalId) return
    if (!(await Region.exists({ _id: regionalId, companyId, ativa: true }))) {
        throw new DomainError(400, "A regional não existe nesta empresa ou está inativa", "INVALID_REGION")
    }
}
