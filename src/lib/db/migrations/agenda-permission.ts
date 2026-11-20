import mongoose, { type Types } from "mongoose"
import { recordAudit } from "@/lib/audit/record"
import { Role } from "@/lib/db/models/Role"
import { logger } from "@/lib/logger"
import type { Migration } from "./index"

/**
 * Tarefas e Agenda (issue #89): concede as chaves novas aos perfis já salvos (o Administrador tem o
 * coringa e perfis novos recebem pelo `bootstrap-roles`). Roda UMA vez (marcador em
 * `schema_migrations`): se o Admin tirar a chave depois, ela não volta. Cada perfil alterado é auditado.
 * - `agenda.own`: quem vê a Minha carteira (`clients.portfolio` ou o grupo `clientes`).
 * - `agenda.team`: dos anteriores, quem não tem a carteira restrita (gerente, supervisor, Diretoria).
 * - `settings.portfolio.view/edit`: quem já altera alguma configuração da empresa.
 */

const MARKER = "agenda-permission"
const AUDIT_USER = "system-migration"
const PORTFOLIO = ["clients.portfolio", "clientes"]
/** Folhas `settings.*.edit|manage` e os grupos de configuração (que as incluem). */
const EDITS_SETTINGS = /^(settings\.[a-z_.]+\.(edit|manage)|configuracoes-[a-z-]+)$/

interface RoleRow {
    _id: Types.ObjectId
    permissoes?: string[]
    escopos?: string[]
}

export function agendaGrantsFor(role: RoleRow): string[] {
    const permissoes = new Set(role.permissoes ?? [])
    if (permissoes.has("*") || permissoes.has("configuracoes")) return []
    const grants: string[] = []
    const seesPortfolio = PORTFOLIO.some((key) => permissoes.has(key))
    const hasAgenda = permissoes.has("agenda")
    if (seesPortfolio && !hasAgenda && !permissoes.has("agenda.own")) grants.push("agenda.own")
    if (seesPortfolio && !hasAgenda && !permissoes.has("agenda.team") && !(role.escopos ?? []).includes("carteira")) grants.push("agenda.team")
    const editsSettings = [...permissoes].some((key) => EDITS_SETTINGS.test(key) && key !== "configuracoes-carteira")
    if (editsSettings && !permissoes.has("configuracoes-carteira")) {
        for (const key of ["settings.portfolio.view", "settings.portfolio.edit"]) if (!permissoes.has(key)) grants.push(key)
    }
    return grants
}

export async function grantAgendaPermissions(): Promise<number> {
    const db = mongoose.connection.db
    if (!db) return 0
    const markers = db.collection<{ _id: string; em: Date }>("schema_migrations")
    if (await markers.findOne({ _id: MARKER })) return 0

    const roles = (await Role.find({}).select({ _id: 1, permissoes: 1, escopos: 1 }).lean()) as RoleRow[]
    let updated = 0
    for (const role of roles) {
        const grants = agendaGrantsFor(role)
        if (!grants.length) continue
        const result = await Role.updateOne({ _id: role._id }, { $addToSet: { permissoes: { $each: grants } } })
        if (!result.modifiedCount) continue
        updated += 1
        await recordAudit({ userId: AUDIT_USER, entidade: "Perfil", entidadeId: String(role._id), acao: "ATUALIZAR", antes: { permissoes: [] }, depois: { permissoes: grants } })
    }

    await markers.updateOne({ _id: MARKER }, { $setOnInsert: { em: new Date() } }, { upsert: true })
    if (updated) logger.info({ updated }, "[migration] Permissões de Tarefas e Agenda concedidas")
    return updated
}

export const agendaPermissionMigration: Migration = {
    name: MARKER,
    async run() {
        try {
            await grantAgendaPermissions()
        } catch (err) {
            // Sem o marcador, o próximo boot tenta de novo.
            logger.error({ err }, "[migration] Falha ao conceder as permissões de Tarefas e Agenda")
        }
    },
}
