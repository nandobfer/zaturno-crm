/**
 * Filial do cliente garimpado pelo endereço (ZC-50). Módulo PURO: a filial ativa da mesma cidade e UF; sem ela, a
 * ÚNICA filial ativa da mesma UF. Empate (duas na cidade, ou nenhuma na cidade e duas na UF) ou nenhuma: sem filial.
 */
export interface BranchAddress {
    id: string
    cidade?: string | null
    uf?: string | null
    ativa: boolean
}

export const normalizePlace = (value: string | null | undefined): string =>
    (value ?? "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .trim()
        .toLowerCase()
        .replace(/\s+/g, " ")

export function pickBranchByAddress(branches: readonly BranchAddress[], address: { cidade?: string | null; uf?: string | null }): string | null {
    const uf = normalizePlace(address.uf)
    if (!uf) return null
    const sameUf = branches.filter((branch) => branch.ativa && normalizePlace(branch.uf) === uf)
    const cidade = normalizePlace(address.cidade)
    if (cidade) {
        const sameCity = sameUf.filter((branch) => normalizePlace(branch.cidade) === cidade)
        if (sameCity.length === 1) return sameCity[0]!.id
        if (sameCity.length > 1) return null
    }
    return sameUf.length === 1 ? sameUf[0]!.id : null
}
