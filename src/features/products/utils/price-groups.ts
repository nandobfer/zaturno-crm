import { ALL_UFS } from "../pricing"
import type { ProductPriceDto } from "../types"

export interface PriceGroup {
    uf: string
    /** Linha que vale hoje; `null` quando a UF só tem preço agendado. */
    vigente: ProductPriceDto | null
    /** Futuras, da mais próxima para a mais distante. */
    agendados: ProductPriceDto[]
    /** Já substituídas, da mais recente para a mais antiga. */
    anteriores: ProductPriceDto[]
}

/** Linhas do produto agrupadas por UF ("Todas as UFs" primeiro). Puro: a tela só desenha. */
export function groupPricesByUf(precos: readonly ProductPriceDto[]): PriceGroup[] {
    const groups = new Map<string, PriceGroup>()
    for (const entry of precos) {
        const group = groups.get(entry.uf) ?? { uf: entry.uf, vigente: null, agendados: [], anteriores: [] }
        if (entry.situacao === "vigente") group.vigente = entry
        else if (entry.situacao === "agendado") group.agendados.push(entry)
        else group.anteriores.push(entry)
        groups.set(entry.uf, group)
    }
    for (const group of groups.values()) {
        group.agendados.sort((a, b) => a.vigenteDesde.localeCompare(b.vigenteDesde))
        group.anteriores.sort((a, b) => b.vigenteDesde.localeCompare(a.vigenteDesde))
    }
    return [...groups.values()].sort((a, b) => (a.uf === ALL_UFS ? -1 : b.uf === ALL_UFS ? 1 : a.uf.localeCompare(b.uf)))
}

export const ufLabel = (uf: string) => (uf === ALL_UFS ? "Todas as UFs" : uf)

/** `yyyy-MM-dd` → `dd/MM/yyyy` (sem fuso: o dia já vem em Brasília). */
export const dayLabel = (day: string) => day.split("-").reverse().join("/")
