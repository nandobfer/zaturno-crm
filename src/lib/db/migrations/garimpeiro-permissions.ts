import mongoose from "mongoose"
import { recordAudit } from "@/lib/audit/record"
import { Role } from "@/lib/db/models/Role"
import { logger } from "@/lib/logger"
import type { Migration } from "./index"

/**
 * Agente Garimpeiro (ZC-50): folhas novas `garimpeiro.view` e `garimpeiro.configure`. Os perfis já salvos (globais e
 * os da empresa) que configuram o Agente Atendente (`sales_agent.configure`) ganham as duas, uma vez; o Administrador
 * já as tem pelo coringa `*`. Auditado por perfil, com a empresa quando o perfil é da empresa.
 */

const AUDIT_USER = "system-migration"
export const GARIMPEIRO_GRANTS_MARKER = "garimpeiro-permissions:grants"
export const GARIMPEIRO_GRANTED_KEYS = ["garimpeiro.view", "garimpeiro.configure"] as const
const REQUIRES = "sales_agent.configure"

export async function grantGarimpeiroPermissions(): Promise<number> {
    const db = mongoose.connection.db
    if (!db) return 0
    const markers = db.collection<{ _id: string; em: Date }>("schema_migrations")
    if (await markers.findOne({ _id: GARIMPEIRO_GRANTS_MARKER })) return 0
    const roles = await Role.find({ permissoes: REQUIRES, $nor: [{ permissoes: "*" }, { permissoes: { $all: [...GARIMPEIRO_GRANTED_KEYS] } }] })
        .select({ _id: 1, companyId: 1, permissoes: 1 })
        .lean<Array<{ _id: mongoose.Types.ObjectId; companyId?: mongoose.Types.ObjectId | null; permissoes?: string[] }>>()
    let updated = 0
    for (const role of roles) {
        const added = GARIMPEIRO_GRANTED_KEYS.filter((key) => !(role.permissoes ?? []).includes(key))
        const result = await Role.updateOne({ _id: role._id }, { $addToSet: { permissoes: { $each: added } } })
        if (!result.modifiedCount) continue
        updated += 1
        await recordAudit({
            ...(role.companyId ? { companyId: role.companyId } : {}),
            userId: AUDIT_USER,
            entidade: "Perfil",
            entidadeId: String(role._id),
            acao: "ATUALIZAR",
            antes: { permissoes: [] },
            depois: { permissoes: added },
        })
    }
    await markers.updateOne({ _id: GARIMPEIRO_GRANTS_MARKER }, { $setOnInsert: { em: new Date() } }, { upsert: true })
    if (updated) logger.info({ updated }, "[migration] Permissões do Agente Garimpeiro concedidas aos perfis")
    return updated
}

export const garimpeiroPermissionsMigration: Migration = {
    name: "garimpeiro-permissions",
    async run() {
        try {
            await grantGarimpeiroPermissions()
        } catch (err) {
            logger.error({ err }, "[migration] Falha ao conceder as permissões do Agente Garimpeiro")
        }
    },
}
