import mongoose from "mongoose"
import { recordAudit } from "@/lib/audit/record"
import { Role } from "@/lib/db/models/Role"
import { logger } from "@/lib/logger"
import type { Migration } from "./index"

/**
 * Agente Vendedor (issue #30): folhas novas no catálogo. Os perfis já salvos ganham, uma vez:
 *
 * - `sales_agent.view` (Atuação): Diretoria e Gerente;
 * - `conversations.contact_memories`: quem assume conversas (`conversations.take`) — Gerente e Vendedor.
 *
 * `sales_agent.configure` e `integrations.ai.*` ficam só com o Administrador (coringa `*`). A
 * antiga folha `integrations.agents.view` ("Em desenvolvimento") sai dos perfis. Só operações
 * diretas nos models (a migração roda dentro do `dbConnect`). Roda UMA vez.
 */

const AUDIT_USER = "system-migration"
const MARKER = "sales-agent-permissions:grants"

type Grant = { grant: string } & ({ requires: readonly string[] } | { slug: string })

export const SALES_AGENT_GRANTS: readonly Grant[] = [
    { slug: "diretoria", grant: "sales_agent.view" },
    { slug: "gerente", grant: "sales_agent.view" },
    { requires: ["conversations.take"], grant: "conversations.contact_memories" },
]

export async function grantSalesAgentPermissions(): Promise<number> {
    const db = mongoose.connection.db
    if (!db) return 0
    const markers = db.collection<{ _id: string; em: Date }>("schema_migrations")
    if (await markers.findOne({ _id: MARKER })) return 0
    let updated = 0
    for (const item of SALES_AGENT_GRANTS) {
        const target = "slug" in item ? { slug: item.slug } : { permissoes: { $all: item.requires } }
        const roles = await Role.find({ ...target, $nor: [{ permissoes: item.grant }, { permissoes: "*" }] })
            .select({ _id: 1 })
            .lean()
        for (const role of roles) {
            const result = await Role.updateOne({ _id: role._id }, { $addToSet: { permissoes: item.grant } })
            if (!result.modifiedCount) continue
            updated += 1
            await recordAudit({ userId: AUDIT_USER, entidade: "Perfil", entidadeId: String(role._id), acao: "ATUALIZAR", antes: { permissoes: [] }, depois: { permissoes: [item.grant] } })
        }
    }
    await Role.updateMany({ permissoes: "integrations.agents.view" }, { $pull: { permissoes: "integrations.agents.view" } })
    await markers.updateOne({ _id: MARKER }, { $setOnInsert: { em: new Date() } }, { upsert: true })
    if (updated) logger.info({ updated }, "[migration] Permissões do Agente Atendente concedidas aos perfis")
    return updated
}

export const salesAgentPermissionsMigration: Migration = {
    name: "sales-agent-permissions",
    async run() {
        try {
            await grantSalesAgentPermissions()
        } catch (err) {
            logger.error({ err }, "[migration] Falha ao conceder as permissões do Agente Atendente")
        }
    },
}
