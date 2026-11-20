import mongoose, { type Types } from "mongoose"
import { recordAudit } from "@/lib/audit/record"
import { Role } from "@/lib/db/models/Role"
import { logger } from "@/lib/logger"
import type { Migration } from "./index"

/**
 * Visitas e check-in (issue #51): concede as chaves novas aos perfis já salvos (o Administrador tem o coringa e
 * perfis novos recebem pelo `bootstrap-roles`). Roda UMA vez (marcador em `schema_migrations`): se o Admin tirar
 * a chave depois, ela não volta. Cada perfil alterado é auditado. Só operações diretas no modelo (a migração roda
 * dentro do `dbConnect`).
 * - `visits.view` + `visits.checkin`: quem usa as próprias Tarefas e Agenda — exceto a Diretoria, que não faz
 *   check-in (só `visits.view`);
 * - `visits.team`: quem vê a Agenda da equipe;
 * - `settings.portfolio.visits`: quem já altera os tipos de compromisso da aba Carteira.
 */

const MARKER = "visits-permission"
const AUDIT_USER = "system-migration"
const NO_CHECKIN_SLUGS = new Set(["diretoria"])

interface RoleRow {
    _id: Types.ObjectId
    slug?: string | null
    permissoes?: string[]
}

export function visitsGrantsFor(role: RoleRow): string[] {
    const permissoes = new Set(role.permissoes ?? [])
    if (permissoes.has("*") || permissoes.has("visitas")) return []
    const grants: string[] = []
    const agendaGroup = permissoes.has("agenda")
    if (agendaGroup || permissoes.has("agenda.own")) {
        grants.push("visits.view")
        if (!NO_CHECKIN_SLUGS.has(role.slug ?? "")) grants.push("visits.checkin")
    }
    if (agendaGroup || permissoes.has("agenda.team")) grants.push("visits.view", "visits.team")
    const settingsGroup = permissoes.has("configuracoes") || permissoes.has("configuracoes-carteira")
    if (!settingsGroup && permissoes.has("settings.portfolio.edit")) grants.push("settings.portfolio.visits")
    return [...new Set(grants)].filter((key) => !permissoes.has(key))
}

export async function grantVisitsPermissions(): Promise<number> {
    const db = mongoose.connection.db
    if (!db) return 0
    const markers = db.collection<{ _id: string; em: Date }>("schema_migrations")
    if (await markers.findOne({ _id: MARKER })) return 0

    const roles = (await Role.find({}).select({ _id: 1, slug: 1, permissoes: 1 }).lean()) as RoleRow[]
    let updated = 0
    for (const role of roles) {
        const grants = visitsGrantsFor(role)
        if (!grants.length) continue
        const result = await Role.updateOne({ _id: role._id }, { $addToSet: { permissoes: { $each: grants } } })
        if (!result.modifiedCount) continue
        updated += 1
        await recordAudit({ userId: AUDIT_USER, entidade: "Perfil", entidadeId: String(role._id), acao: "ATUALIZAR", antes: { permissoes: [] }, depois: { permissoes: grants } })
    }

    await markers.updateOne({ _id: MARKER }, { $setOnInsert: { em: new Date() } }, { upsert: true })
    if (updated) logger.info({ updated }, "[migration] Permissões de Visitas concedidas")
    return updated
}

export const visitsPermissionMigration: Migration = {
    name: MARKER,
    async run() {
        try {
            await grantVisitsPermissions()
        } catch (err) {
            // Sem o marcador, o próximo boot tenta de novo.
            logger.error({ err }, "[migration] Falha ao conceder as permissões de Visitas")
        }
    },
}
