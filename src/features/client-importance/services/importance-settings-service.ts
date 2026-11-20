import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { PortfolioSettings } from "@/lib/db/models/PortfolioSettings"
import { recordAudit } from "@/lib/audit/record"
import type { CompanyContext } from "@/lib/auth/context"
import { loggerFor } from "@/lib/logger"
import { publishPortfoliosChanged } from "@/features/portfolios/services/events"
import type { ImportanceSettingsInput } from "../schemas"
import type { ImportanceSettingsDto } from "../types"
import { getImportanceSettings, importanceDistribution, recalculateCompanyImportance } from "./importance-service"

/** Configurações › Carteira › Importância (issue #87): cortes de Alta e Média e a tarefa atrasada no topo. */
export async function getImportanceSettingsDto(companyId: string): Promise<ImportanceSettingsDto> {
    const [settings, distribuicao] = await Promise.all([getImportanceSettings(companyId), importanceDistribution(companyId)])
    return { ...settings, distribuicao }
}

/**
 * Grava, audita (`ConfiguracaoCarteira`) e recalcula a Importância NA HORA (critério 3). Falha no cálculo
 * não desfaz a configuração: fica no log e a rotina diária corrige.
 */
export async function saveImportanceSettings(ctx: CompanyContext, input: ImportanceSettingsInput): Promise<ImportanceSettingsDto> {
    await dbConnect()
    const before = await getImportanceSettings(ctx.companyId)
    const next = { corteAlta: input.corteAlta, corteMedia: input.corteMedia, atrasadasPrimeiro: input.atrasadasPrimeiro }
    await PortfolioSettings.updateOne({ companyId: new Types.ObjectId(ctx.companyId) }, { $set: { importancia: next, updatedAt: new Date() } }, { upsert: true })
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: "ConfiguracaoCarteira", entidadeId: ctx.companyId, acao: "ATUALIZAR", antes: { importancia: before }, depois: { importancia: next } })
    const log = loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId })
    log.info({ importancia: next }, "[carteira] Importância do cliente alterada")
    const cutsChanged = before.corteAlta !== next.corteAlta || before.corteMedia !== next.corteMedia
    if (cutsChanged) {
        try {
            await recalculateCompanyImportance(ctx.companyId, new Date(), next)
        } catch (error) {
            log.error({ err: error }, "[carteira] Falha ao recalcular a Importância depois de mudar os cortes")
        }
    }
    await publishPortfoliosChanged(ctx.companyId, null, "configuracao")
    return { ...next, distribuicao: await importanceDistribution(ctx.companyId) }
}
