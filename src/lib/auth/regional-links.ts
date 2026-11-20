import { dbConnect } from "@/lib/db"
import { Branch } from "@/lib/db/models/Branch"
import { Region } from "@/lib/db/models/Region"
import type { CompanyLink } from "./assignment"

/**
 * Vínculo por regional → filiais. As filiais que o usuário enxerga numa empresa são as
 * vinculadas diretamente MAIS as filiais das regionais ATIVAS vinculadas, sempre da MESMA
 * empresa do vínculo. Calculado a cada requisição: filial nova na regional (ou que mudou de
 * regional) muda o acesso na hora, sem editar o usuário. O escopo continua sendo `filial`.
 */
export async function expandRegionalLinks<T extends CompanyLink>(links: readonly T[]): Promise<T[]> {
    const regionIds = [...new Set(links.flatMap((link) => link.regionais ?? []))]
    if (regionIds.length === 0) return [...links]

    await dbConnect()
    const regions = await Region.find({ _id: { $in: regionIds }, ativa: true }).select("_id companyId").lean()
    const regionCompany = new Map(regions.map((region) => [String(region._id), String(region.companyId)]))
    const branches = regions.length
        ? await Branch.find({ regionalId: { $in: regions.map((region) => region._id) } }).select("_id companyId regionalId").lean()
        : []

    return links.map((link) => {
        const valid = new Set((link.regionais ?? []).filter((id) => regionCompany.get(id) === link.companyId))
        if (valid.size === 0) return link
        const fromRegions = branches
            .filter((branch) => String(branch.companyId) === link.companyId && valid.has(String(branch.regionalId)))
            .map((branch) => String(branch._id))
        return { ...link, filiais: [...new Set([...link.filiais, ...fromRegions])] }
    })
}
