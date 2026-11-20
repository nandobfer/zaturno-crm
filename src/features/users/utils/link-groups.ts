import type { BranchDto, RegionDto } from "@/features/companies/types"

/** Grupo da árvore empresa → regional → filiais do vínculo do usuário. */
export interface BranchGroup {
    /** `null` = filiais sem regional. */
    region: RegionDto | null
    /** Pode marcar/desmarcar a regional (ativa, ou inativa já vinculada para poder desmarcar). */
    selectable: boolean
    /** Regional ativa e marcada: as filiais do grupo entram "pela regional". */
    covers: boolean
    branches: BranchDto[]
}

/**
 * Agrupa as filiais pela regional, na ordem do código da regional; "Sem regional" por último.
 * Regional inativa não vinculada aparece só se tiver filiais (sem caixa de seleção); filial de
 * regional desconhecida cai em "Sem regional".
 */
export function groupBranchesByRegion(branches: readonly BranchDto[], regions: readonly RegionDto[], linkedRegionIds: readonly string[]): BranchGroup[] {
    const linked = new Set(linkedRegionIds)
    const known = new Map(regions.map((region) => [region.id, region]))
    const byRegion = new Map<string | null, BranchDto[]>()
    for (const branch of branches) {
        const key = branch.regionalId && known.has(branch.regionalId) ? branch.regionalId : null
        byRegion.set(key, [...(byRegion.get(key) ?? []), branch])
    }

    const groups: BranchGroup[] = [...regions]
        .sort((a, b) => a.codigo.localeCompare(b.codigo, "pt-BR", { numeric: true }))
        .filter((region) => region.ativa || linked.has(region.id) || byRegion.has(region.id))
        .map((region) => ({
            region,
            selectable: region.ativa || linked.has(region.id),
            covers: region.ativa && linked.has(region.id),
            branches: byRegion.get(region.id) ?? [],
        }))
    const loose = byRegion.get(null)
    if (loose?.length) groups.push({ region: null, selectable: false, covers: false, branches: loose })
    return groups
}

/** Quantas filiais do grupo estão marcadas uma a uma (sem contar a cobertura da regional). */
export function directSelectionCount(group: BranchGroup, filiais: readonly string[]): number {
    const selected = new Set(filiais)
    return group.branches.filter((branch) => selected.has(branch.id)).length
}

/**
 * Marca/desmarca a regional do grupo. Ao marcar, as filiais dela marcadas uma a uma saem do
 * vínculo (a regional já cobre); ao desmarcar, nada volta marcado. Marcar todas as filiais uma a
 * uma NÃO marca a regional: a regional inclui as filiais futuras e isso é decisão explícita.
 */
export function toggleRegionLink<T extends { filiais: string[]; regionais: string[] }>(link: T, group: BranchGroup): T {
    const regionId = group.region?.id
    if (!regionId) return link
    if (link.regionais.includes(regionId)) return { ...link, regionais: link.regionais.filter((id) => id !== regionId) }
    const covered = new Set(group.branches.map((branch) => branch.id))
    return { ...link, regionais: [...link.regionais, regionId], filiais: link.filiais.filter((id) => !covered.has(id)) }
}
