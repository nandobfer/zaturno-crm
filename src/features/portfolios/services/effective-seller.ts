import mongoose, { Types } from "mongoose"
import { PortfolioCoverage } from "@/lib/db/models/PortfolioCoverage"
import { brasiliaDay } from "@/features/offers/constants"
import { activeCoverageFilter } from "../utils/coverage"

/**
 * Provisório que cobre HOJE o titular (cobertura temporária, issue #88), ou `null`. A regra da carteira
 * entrega as conversas dos clientes do titular a ele; o dono continua o titular. Sem conexão com o banco
 * (testes de unidade), não há cobertura.
 */
export async function coverageProvisorioFor(companyId: string, titularId: string | null, now: Date = new Date()): Promise<string | null> {
    if (!titularId || mongoose.connection.readyState !== 1 || !Types.ObjectId.isValid(titularId)) return null
    const coverage = await PortfolioCoverage.findOne({ companyId, titularId, ...activeCoverageFilter(brasiliaDay(now)) })
        .sort({ inicio: 1 })
        .select("provisorioId")
        .lean()
    return coverage ? String(coverage.provisorioId) : null
}
