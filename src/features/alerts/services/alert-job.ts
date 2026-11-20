import type { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Company } from "@/lib/db/models/Company"
import { AlertSettings } from "@/lib/db/models/AlertSettings"
import { logger } from "@/lib/logger"
import { evaluateCompanyAlerts } from "./alert-engine"

/**
 * Rotina `central-de-alertas` (a cada 15 min, Docker e Vercel pelo mesmo agendador). Avalia as empresas
 * ativas começando pelas avaliadas há mais tempo; o que não couber no orçamento de tempo fica para a
 * próxima execução.
 */
const TIME_BUDGET_MS = 45_000

export async function runAlertRoutine(now: Date = new Date()): Promise<string> {
    await dbConnect()
    const deadline = Date.now() + TIME_BUDGET_MS
    const companies = (await Company.find({ ativa: true }).select("_id").lean()) as Array<{ _id: Types.ObjectId }>
    const evaluated = new Map(
        ((await AlertSettings.find({}).select({ companyId: 1, avaliadoEm: 1 }).lean()) as Array<{ companyId: Types.ObjectId; avaliadoEm?: Date | null }>).map((row) => [String(row.companyId), row.avaliadoEm ? new Date(row.avaliadoEm).getTime() : 0]),
    )
    const queue = companies.map((company) => String(company._id)).sort((a, b) => (evaluated.get(a) ?? 0) - (evaluated.get(b) ?? 0))
    let empresas = 0
    let criados = 0
    let fechados = 0
    for (const companyId of queue) {
        if (Date.now() >= deadline) break
        try {
            const result = await evaluateCompanyAlerts(companyId, now)
            empresas += 1
            criados += result.criados + result.reabertos
            fechados += result.fechados
        } catch (err) {
            logger.error({ err, companyId }, "[alerts] Falha ao avaliar os alertas da empresa")
        }
    }
    return `Empresas avaliadas: ${empresas}/${queue.length}; alertas abertos ou reabertos: ${criados}; fechados sozinhos: ${fechados}`
}
