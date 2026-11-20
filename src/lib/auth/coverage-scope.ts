import mongoose, { Types } from "mongoose"
import { PortfolioCoverage } from "@/lib/db/models/PortfolioCoverage"
import { logger } from "@/lib/logger"

/**
 * Titulares cobertos HOJE pelo usuário numa cobertura temporária da carteira (issue #88): entram no
 * escopo `carteira` dele (vê e atende os clientes do titular, sem virar o dono). Cache curto por
 * empresa e usuário; a criação e o encerramento de cobertura limpam o cache. Sem conexão com o banco
 * (ex.: testes de unidade), nada é consultado.
 */

const TTL_MS = 30_000
const cache = new Map<string, { at: number; value: Promise<string[]> }>()

const today = (now: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(now)

export async function coveredTitularIds(companyId: string, userId: string, now: Date = new Date()): Promise<string[]> {
    if (mongoose.connection.readyState !== 1 || !Types.ObjectId.isValid(companyId) || !Types.ObjectId.isValid(userId)) return []
    const key = `${companyId}:${userId}`
    const hit = cache.get(key)
    if (hit && now.getTime() - hit.at < TTL_MS) return hit.value
    const day = today(now)
    const value = PortfolioCoverage.find({ companyId, provisorioId: userId, encerradaEm: null, inicio: { $lte: day }, fim: { $gte: day } })
        .select("titularId")
        .lean()
        .then((rows) => [...new Set(rows.map((row) => String(row.titularId)))])
        .catch((err: unknown) => {
            logger.error({ err, companyId }, "[carteira] Falha ao ler as coberturas do usuário")
            cache.delete(key)
            return [] as string[]
        })
    cache.set(key, { at: now.getTime(), value })
    return value
}

/** Depois de criar, encerrar ou aplicar uma cobertura. */
export function clearCoverageScopeCache(): void {
    cache.clear()
}
