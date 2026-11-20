import { Types } from "mongoose"
import { PortfolioCoverage } from "@/lib/db/models/PortfolioCoverage"
import { brasiliaDay } from "@/features/offers/constants"
import { userDisplayNames } from "@/features/users/services/user-display-names"
import type { CoverageBadgeDto } from "../types"
import { activeCoverageFilter } from "../utils/coverage"
import { contactReference, returnBadgeDays, type ReturnSettings } from "../utils/return-rule"
import { saleTrialDaysLeft } from "../utils/sale-trial"

/**
 * Selos da carteira (issue #88) para uma página de clientes: "Provisório: {nome} até dd/mm" (cobertura
 * ativa do dono), "Volta ao Bolsão em {n} dias" (dentro da janela de aviso) e "Sem venda: volta ao Bolsão em
 * {n} dias" (Prazo para vender cliente do Bolsão, issue #245, durante todo o prazo). Uma consulta por página.
 */

export interface BadgeRow {
    _id: Types.ObjectId
    vendedorId?: Types.ObjectId | null
    carteiraContatoEm?: Date | null
    ultimaCompraEm?: Date | null
    carteiraTeste?: { ate: Date } | null
}

export interface PortfolioBadges {
    cobertura: CoverageBadgeDto | null
    voltaAoBolsaoEm: number | null
    semVendaVoltaEm: number | null
}

/** Cobertura ativa de cada titular (titularId → provisório e fim). */
export async function activeCoveragesByTitular(companyId: string, titularIds: readonly string[], now: Date = new Date()): Promise<Map<string, CoverageBadgeDto>> {
    const ids = [...new Set(titularIds)].filter((id) => Types.ObjectId.isValid(id))
    if (!ids.length) return new Map()
    const rows = await PortfolioCoverage.find({ companyId, titularId: { $in: ids.map((id) => new Types.ObjectId(id)) }, ...activeCoverageFilter(brasiliaDay(now)) })
        .sort({ inicio: 1 })
        .select("titularId provisorioId fim")
        .lean()
    const names = await userDisplayNames(rows.map((row) => String(row.provisorioId)))
    const map = new Map<string, CoverageBadgeDto>()
    for (const row of rows) {
        const titular = String(row.titularId)
        if (map.has(titular)) continue
        const provisorioId = String(row.provisorioId)
        map.set(titular, { provisorioId, provisorioNome: names.get(provisorioId) ?? "Vendedor sem acesso", fim: row.fim })
    }
    return map
}

export async function portfolioBadges(companyId: string, rows: readonly BadgeRow[], settings: ReturnSettings, now: Date = new Date()): Promise<Map<string, PortfolioBadges>> {
    const coverages = await activeCoveragesByTitular(
        companyId,
        rows.flatMap((row) => (row.vendedorId ? [String(row.vendedorId)] : [])),
        now,
    )
    return new Map(
        rows.map((row) => {
            const owner = row.vendedorId ? String(row.vendedorId) : null
            const reference = owner ? contactReference(row.carteiraContatoEm, row.ultimaCompraEm) : null
            return [
                String(row._id),
                {
                    cobertura: owner ? (coverages.get(owner) ?? null) : null,
                    voltaAoBolsaoEm: owner && row.carteiraContatoEm ? returnBadgeDays(reference, settings, now) : null,
                    semVendaVoltaEm: owner && row.carteiraTeste?.ate ? saleTrialDaysLeft(row.carteiraTeste.ate, now) : null,
                },
            ]
        }),
    )
}
