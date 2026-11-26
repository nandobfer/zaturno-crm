import { AiFeatureSettings } from "@/lib/db/models/AiFeatureSettings"
import { AuditLog } from "@/lib/db/models/AuditLog"
import { Integration } from "@/lib/db/models/Integration"
import { logger } from "@/lib/logger"
import type { Migration } from "./index"

/**
 * O provedor "OpenCode" (servidor `opencode serve`) saiu da lista padrão, substituído pelo OpenCode Go.
 * Usos de IA salvos com ele ficam sem provedor/modelo e desligados — sem isso o schema recusaria o
 * documento e a configuração inteira (instruções, limites) voltaria ao padrão. O mesmo vale para um
 * fallback que apontasse para ele (o antigo `fallback` único ou um item da lista `fallbacks`). Idempotente; só operações diretas no modelo; auditado.
 */
export async function moveAiFeaturesOffOpencode(): Promise<string[]> {
    const docs = (await AiFeatureSettings.find({ $or: [{ "settings.provider": "opencode" }, { "settings.fallback.provider": "opencode" }, { "settings.fallbacks.provider": "opencode" }] }).lean()) as Array<{ feature: string; settings: Record<string, unknown> }>
    const changed: string[] = []
    for (const doc of docs) {
        const before = doc.settings
        const primaryGone = before.provider === "opencode"
        const next: Record<string, unknown> = { ...before, ...(primaryGone ? { provider: null, model: null, variant: null, enabled: false } : {}) }
        if ((before.fallback as { provider?: string } | null | undefined)?.provider === "opencode") next.fallback = null
        if (Array.isArray(before.fallbacks)) next.fallbacks = (before.fallbacks as Array<{ provider?: string } | null>).filter((item) => item?.provider !== "opencode")
        await AiFeatureSettings.updateOne({ feature: doc.feature }, { $set: { settings: next, updatedBy: "system", updatedAt: new Date() } })
        await AuditLog.create({ companyId: null, userId: "system", entidade: "UsoIA", entidadeId: doc.feature, acao: "ATUALIZAR", timestamp: new Date(), dadosAnteriores: before, dadosNovos: next })
        changed.push(doc.feature)
    }
    if (changed.length) logger.warn({ features: changed }, "[migration] Usos de IA com o OpenCode (servidor) ficaram sem provedor e desligados: escolha outro provedor")
    return changed
}

/** Integração antiga do OpenCode servidor: apagada (o segredo `password` não fica órfão no banco). */
export const OPENCODE_SERVER_INTEGRATION_ID = "ai_opencode"

export async function removeOpencodeServerIntegration(): Promise<boolean> {
    const { deletedCount } = await Integration.deleteOne({ integrationId: OPENCODE_SERVER_INTEGRATION_ID })
    if (!deletedCount) return false
    // Auditoria sem os valores: o documento tinha segredo (senha do servidor).
    await AuditLog.create({ companyId: null, userId: "system", entidade: "Integracao", entidadeId: OPENCODE_SERVER_INTEGRATION_ID, acao: "EXCLUIR", timestamp: new Date(), dadosAnteriores: { integrationId: OPENCODE_SERVER_INTEGRATION_ID } })
    logger.warn({ integrationId: OPENCODE_SERVER_INTEGRATION_ID }, "[migration] Integração do OpenCode (servidor) removida com os segredos")
    return true
}

export const aiOpencodeToGoMigration: Migration = {
    name: "ai-opencode-to-go",
    async run() {
        await moveAiFeaturesOffOpencode()
        await removeOpencodeServerIntegration()
    },
}
