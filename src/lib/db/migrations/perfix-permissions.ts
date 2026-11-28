import mongoose, { type Types } from "mongoose"
import { recordAudit } from "@/lib/audit/record"
import { Role } from "@/lib/db/models/Role"
import { logger } from "@/lib/logger"
import type { Migration } from "./index"

/**
 * Integração Perfix (ZC-71): o perfil padrão dos novos usuários saiu da Autenticação para o Perfix. Concede aos perfis
 * já salvos (globais e por empresa) as chaves novas equivalentes às que já tinham, para ninguém perder acesso:
 * `integrations.auth.view` → `integrations.perfix.view` e `integrations.auth.edit` → `integrations.perfix.edit`. O
 * coringa `*` e o grupo `integracoes` já cobrem as novas. Roda UMA vez (marcador em `schema_migrations`); cada perfil
 * alterado é auditado como sistema.
 */

const MARKER = "perfix-permissions"
const AUDIT_USER = "system-migration"

const EQUIVALENTS: ReadonlyArray<readonly [from: string, to: string]> = [
    ["integrations.auth.view", "integrations.perfix.view"],
    ["integrations.auth.edit", "integrations.perfix.edit"],
]

interface RoleRow {
    _id: Types.ObjectId
    permissoes?: string[]
}

export function perfixGrantsFor(role: Pick<RoleRow, "permissoes">): string[] {
    const permissoes = new Set(role.permissoes ?? [])
    if (permissoes.has("*") || permissoes.has("integracoes")) return []
    // O grupo da Autenticação inteiro (`integracao-auth`) conta como as duas chaves.
    const hasAuthGroup = permissoes.has("integracao-auth")
    return EQUIVALENTS.filter(([from, to]) => (hasAuthGroup || permissoes.has(from)) && !permissoes.has(to)).map(([, to]) => to)
}

export async function grantPerfixPermissions(): Promise<number> {
    const db = mongoose.connection.db
    if (!db) return 0
    const markers = db.collection<{ _id: string; em: Date }>("schema_migrations")
    if (await markers.findOne({ _id: MARKER })) return 0

    const roles = (await Role.find({}).select({ _id: 1, permissoes: 1 }).lean()) as RoleRow[]
    let updated = 0
    for (const role of roles) {
        const grants = perfixGrantsFor(role)
        if (!grants.length) continue
        const result = await Role.updateOne({ _id: role._id }, { $addToSet: { permissoes: { $each: grants } } })
        if (!result.modifiedCount) continue
        updated += 1
        await recordAudit({ userId: AUDIT_USER, entidade: "Perfil", entidadeId: String(role._id), acao: "ATUALIZAR", antes: { permissoes: [] }, depois: { permissoes: grants } })
    }

    await markers.updateOne({ _id: MARKER }, { $setOnInsert: { em: new Date() } }, { upsert: true })
    if (updated) logger.info({ updated }, "[migration] Permissões da integração Perfix concedidas")
    return updated
}

export const perfixPermissionsMigration: Migration = {
    name: MARKER,
    async run() {
        try {
            await grantPerfixPermissions()
        } catch (err) {
            // Sem o marcador, o próximo boot tenta de novo.
            logger.error({ err }, "[migration] Falha ao conceder as permissões da integração Perfix")
        }
    },
}
