import mongoose from "mongoose"
import { recordAudit } from "@/lib/audit/record"
import { Role } from "@/lib/db/models/Role"
import { logger } from "@/lib/logger"
import { WILDCARD } from "@/lib/permissions/catalog"
import type { Migration } from "./index"

/**
 * Relatório por campanha (issue #3): concede as chaves novas aos perfis que já existem.
 * - `dashboard.campaign_report` e `dashboard.ranking` a quem tem `dashboard.view` + `campaigns.view`;
 * - `campaigns.clients` a quem tem `campaigns.view` + `clients.view`;
 * - `settings.dashboards.view`/`.edit` a quem já troca a fonte dos dados (`settings.datasources.manage`).
 * Roda UMA vez (marcador em `schema_migrations`): se o Admin tirar a chave depois, ela não volta.
 * Cada perfil alterado é auditado.
 */

const MARKER = "campaign-report-permissions"
const AUDIT_USER = "system-migration"

interface Grant {
    requires: string[]
    keys: string[]
}

export const CAMPAIGN_REPORT_GRANTS: readonly Grant[] = [
    { requires: ["dashboard.view", "campaigns.view"], keys: ["dashboard.campaign_report", "dashboard.ranking"] },
    { requires: ["campaigns.view", "clients.view"], keys: ["campaigns.clients"] },
    { requires: ["settings.datasources.manage"], keys: ["settings.dashboards.view", "settings.dashboards.edit"] },
]

export async function grantCampaignReportPermissions(): Promise<number> {
    const db = mongoose.connection.db
    if (!db) return 0
    const markers = db.collection<{ _id: string; em: Date }>("schema_migrations")
    if (await markers.findOne({ _id: MARKER })) return 0

    const roles = await Role.find({ permissoes: { $ne: WILDCARD } })
        .select({ _id: 1, permissoes: 1 })
        .lean()
    let updated = 0
    for (const role of roles) {
        const current = new Set((role.permissoes ?? []).map(String))
        const added = CAMPAIGN_REPORT_GRANTS.filter((grant) => grant.requires.every((key) => current.has(key)))
            .flatMap((grant) => grant.keys)
            .filter((key) => !current.has(key))
        if (added.length === 0) continue
        const result = await Role.updateOne({ _id: role._id }, { $addToSet: { permissoes: { $each: added } } })
        if (!result.modifiedCount) continue
        updated += 1
        await recordAudit({
            userId: AUDIT_USER,
            entidade: "Perfil",
            entidadeId: String(role._id),
            acao: "ATUALIZAR",
            antes: { permissoes: [] },
            depois: { permissoes: added },
        })
    }

    await markers.updateOne({ _id: MARKER }, { $setOnInsert: { em: new Date() } }, { upsert: true })
    if (updated) logger.info({ updated }, "[migration] Permissões do relatório por campanha concedidas")
    return updated
}

export const campaignReportPermissionsMigration: Migration = {
    name: MARKER,
    async run() {
        try {
            await grantCampaignReportPermissions()
        } catch (err) {
            // Sem o marcador, o próximo boot tenta de novo.
            logger.error({ err }, "[migration] Falha ao conceder as permissões do relatório por campanha")
        }
    },
}
