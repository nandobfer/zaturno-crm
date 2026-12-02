import { recordAudit } from "@/lib/audit/record"
import { Role } from "@/lib/db/models/Role"
import { logger } from "@/lib/logger"
import type { Migration } from "./index"

/**
 * ZC-82 (lib `@nandobfer/integracoes` v0.21.0): Autenticação, Pusher, SMTP e Storage S3 não têm API para explorar
 * (`apiDocs: false`), então as chaves `integrations.<id>.explore` delas saíram do catálogo. Os perfis já salvos perdem
 * as chaves (o model recusa chave desconhecida, e editar o perfil quebraria). Idempotente: sem perfis com as chaves,
 * nada muda.
 */

export const REMOVED_EXPLORE_PERMISSIONS = ["integrations.auth.explore", "integrations.pusher.explore", "integrations.smtp.explore", "integrations.storage_s3.explore"] as const
const AUDIT_USER = "system-migration"

export async function removeIntegrationExplorePermissions(): Promise<number> {
    const removed: readonly string[] = REMOVED_EXPLORE_PERMISSIONS
    const roles = await Role.find({ permissoes: { $in: [...removed] } }).select({ _id: 1, permissoes: 1 }).lean()
    let updated = 0
    for (const role of roles) {
        const result = await Role.updateOne({ _id: role._id }, { $pull: { permissoes: { $in: [...removed] } } })
        if (!result.modifiedCount) continue
        updated += 1
        await recordAudit({
            userId: AUDIT_USER,
            entidade: "Perfil",
            entidadeId: String(role._id),
            acao: "ATUALIZAR",
            antes: { permissoes: (role.permissoes ?? []).filter((key) => removed.includes(key)) },
            depois: { permissoes: [] },
        })
    }
    if (updated) logger.info({ updated }, "[migration] Chaves de explorar de Autenticação, Pusher, SMTP e Storage S3 removidas dos perfis")
    return updated
}

export const removeIntegrationExplorePermissionsMigration: Migration = {
    name: "remove-integration-explore-permissions",
    async run() {
        try {
            await removeIntegrationExplorePermissions()
        } catch (err) {
            logger.error({ err }, "[migration] Falha ao remover as chaves de explorar sem API dos perfis")
        }
    },
}
