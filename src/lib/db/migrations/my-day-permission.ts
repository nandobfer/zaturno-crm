import mongoose, { type Types } from "mongoose"
import { recordAudit } from "@/lib/audit/record"
import { Role } from "@/lib/db/models/Role"
import { logger } from "@/lib/logger"
import type { Migration } from "./index"

/**
 * Meu dia e resumo matinal (issue #90): concede as chaves novas aos perfis já salvos (o Administrador tem o
 * coringa e perfis novos recebem pelo `bootstrap-roles`). Roda UMA vez (marcador em `schema_migrations`): se
 * o Admin tirar a chave depois, ela não volta. Cada perfil alterado é auditado. Só operações diretas no
 * modelo (a migração roda dentro do `dbConnect`).
 * - `my_day.view`: quem usa as próprias Tarefas e Agenda ou vê a Minha carteira.
 * - `settings.portfolio.morning_summary`: quem já altera alguma configuração da aba Carteira.
 */

const MARKER = "my-day-permission"
const AUDIT_USER = "system-migration"
const USES_MY_DAY = ["agenda", "agenda.own", "clientes", "clients.portfolio"]
const EDITS_PORTFOLIO_SETTINGS = ["settings.portfolio.edit", "settings.portfolio.return", "settings.portfolio.importance"]

interface RoleRow {
    _id: Types.ObjectId
    permissoes?: string[]
}

export function myDayGrantsFor(role: RoleRow): string[] {
    const permissoes = new Set(role.permissoes ?? [])
    if (permissoes.has("*")) return []
    const grants: string[] = []
    if (!permissoes.has("meu-dia") && !permissoes.has("my_day.view") && USES_MY_DAY.some((key) => permissoes.has(key))) grants.push("my_day.view")
    const groupGranted = permissoes.has("configuracoes") || permissoes.has("configuracoes-carteira")
    if (!groupGranted && !permissoes.has("settings.portfolio.morning_summary") && EDITS_PORTFOLIO_SETTINGS.some((key) => permissoes.has(key))) grants.push("settings.portfolio.morning_summary")
    return grants
}

export async function grantMyDayPermissions(): Promise<number> {
    const db = mongoose.connection.db
    if (!db) return 0
    const markers = db.collection<{ _id: string; em: Date }>("schema_migrations")
    if (await markers.findOne({ _id: MARKER })) return 0

    const roles = (await Role.find({}).select({ _id: 1, permissoes: 1 }).lean()) as RoleRow[]
    let updated = 0
    for (const role of roles) {
        const grants = myDayGrantsFor(role)
        if (!grants.length) continue
        const result = await Role.updateOne({ _id: role._id }, { $addToSet: { permissoes: { $each: grants } } })
        if (!result.modifiedCount) continue
        updated += 1
        await recordAudit({ userId: AUDIT_USER, entidade: "Perfil", entidadeId: String(role._id), acao: "ATUALIZAR", antes: { permissoes: [] }, depois: { permissoes: grants } })
    }

    await markers.updateOne({ _id: MARKER }, { $setOnInsert: { em: new Date() } }, { upsert: true })
    if (updated) logger.info({ updated }, "[migration] Permissões do Meu dia concedidas")
    return updated
}

export const myDayPermissionMigration: Migration = {
    name: MARKER,
    async run() {
        try {
            await grantMyDayPermissions()
        } catch (err) {
            // Sem o marcador, o próximo boot tenta de novo.
            logger.error({ err }, "[migration] Falha ao conceder as permissões do Meu dia")
        }
    },
}
