import { recordAudit } from "@/lib/audit/record"
import { Role } from "@/lib/db/models/Role"
import { logger } from "@/lib/logger"
import type { Migration } from "./index"

/**
 * `campaigns.templates.create` saiu do catálogo: templates são criados só em Configurações ›
 * WhatsApp › Templates (permissões `settings.whatsapp.templates.*`). Os perfis já salvos perdem a
 * chave (sem efeito, mas some da tela de perfis). Idempotente: sem perfis com a chave, nada muda.
 */

export const REMOVED_CAMPAIGN_TEMPLATE_PERMISSION = "campaigns.templates.create"
const AUDIT_USER = "system-migration"

export async function removeCampaignTemplatePermission(): Promise<number> {
    const roles = await Role.find({ permissoes: REMOVED_CAMPAIGN_TEMPLATE_PERMISSION }).select({ _id: 1, permissoes: 1 }).lean()
    let updated = 0
    for (const role of roles) {
        const result = await Role.updateOne({ _id: role._id }, { $pull: { permissoes: REMOVED_CAMPAIGN_TEMPLATE_PERMISSION } })
        if (!result.modifiedCount) continue
        updated += 1
        await recordAudit({
            userId: AUDIT_USER,
            entidade: "Perfil",
            entidadeId: String(role._id),
            acao: "ATUALIZAR",
            antes: { permissoes: [REMOVED_CAMPAIGN_TEMPLATE_PERMISSION] },
            depois: { permissoes: [] },
        })
    }
    if (updated) logger.info({ updated }, "[migration] Permissão campaigns.templates.create removida dos perfis")
    return updated
}

export const removeCampaignTemplatePermissionMigration: Migration = {
    name: "remove-campaign-template-permission",
    async run() {
        try {
            await removeCampaignTemplatePermission()
        } catch (err) {
            logger.error({ err }, "[migration] Falha ao remover campaigns.templates.create dos perfis")
        }
    },
}
