import mongoose from "mongoose"
import { recordAudit } from "@/lib/audit/record"
import { Role } from "@/lib/db/models/Role"
import { logger } from "@/lib/logger"
import { WILDCARD } from "@/lib/permissions/catalog"
import type { Migration } from "./index"

/**
 * Central de alertas (#166), nos perfis que já existem:
 * - quem acessa o Dashboard (`dashboard.view`) passa a ver, resolver e ignorar alertas;
 * - Diretoria e Gerente passam a ver a configuração dos alertas;
 * - o Gerente passa a alterá-la.
 * Roda UMA vez (marcador em `schema_migrations`): se o Admin tirar a chave depois, ela não volta. Auditado.
 */

const MARKER = "alerts-permissions"
const AUDIT_USER = "system-migration"
const VIEW_SETTINGS_SLUGS = new Set(["diretoria", "gerente"])
const EDIT_SETTINGS_SLUGS = new Set(["gerente"])

function keysFor(role: { slug?: string | null; permissoes: string[] }): string[] {
    const current = new Set(role.permissoes)
    const wanted: string[] = []
    if (current.has("dashboard.view")) wanted.push("alerts.view", "alerts.resolve")
    if (role.slug && VIEW_SETTINGS_SLUGS.has(role.slug)) wanted.push("settings.alerts.view")
    if (role.slug && EDIT_SETTINGS_SLUGS.has(role.slug)) wanted.push("settings.alerts.edit")
    return wanted.filter((key) => !current.has(key))
}

export async function grantAlertsPermissions(): Promise<number> {
    const db = mongoose.connection.db
    if (!db) return 0
    const markers = db.collection<{ _id: string; em: Date }>("schema_migrations")
    if (await markers.findOne({ _id: MARKER })) return 0

    const roles = await Role.find({ permissoes: { $ne: WILDCARD } })
        .select({ _id: 1, slug: 1, permissoes: 1 })
        .lean()
    let updated = 0
    for (const role of roles) {
        const keys = keysFor({ slug: role.slug ? String(role.slug) : null, permissoes: (role.permissoes ?? []).map(String) })
        if (!keys.length) continue
        const result = await Role.updateOne({ _id: role._id }, { $addToSet: { permissoes: { $each: keys } } })
        if (!result.modifiedCount) continue
        updated += 1
        await recordAudit({ userId: AUDIT_USER, entidade: "Perfil", entidadeId: String(role._id), acao: "ATUALIZAR", antes: { permissoes: [] }, depois: { permissoes: keys } })
    }

    await markers.updateOne({ _id: MARKER }, { $setOnInsert: { em: new Date() } }, { upsert: true })
    if (updated) logger.info({ updated }, "[migration] Permissões da central de alertas concedidas")
    return updated
}

export const alertsPermissionsMigration: Migration = {
    name: MARKER,
    async run() {
        try {
            await grantAlertsPermissions()
        } catch (err) {
            // Sem o marcador, o próximo boot tenta de novo.
            logger.error({ err }, "[migration] Falha ao conceder as permissões da central de alertas")
        }
    },
}
