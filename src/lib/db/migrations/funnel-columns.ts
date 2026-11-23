import mongoose from "mongoose"
import { recordAudit } from "@/lib/audit/record"
import { ACTIVE_LEAD_PER_CLIENT_INDEX, ACTIVE_LEAD_PER_CONTACT_INDEX, LEGACY_ACTIVE_LEAD_INDEXES, Lead } from "@/lib/db/models/Lead"
import { Role } from "@/lib/db/models/Role"
import { logger } from "@/lib/logger"
import { WILDCARD } from "@/lib/permissions/catalog"
import { withPermissionDependencies } from "@/lib/permissions/dependencies"
import { CLOSED_STAGES } from "@/features/funnel/board"
import type { Migration } from "./index"

/**
 * Funil configurável por empresa (ZC-29). Idempotente; roda a cada boot e nunca derruba o app.
 *
 * 1. `emAndamento`: preenche nos leads gravados antes do campo (`false` só em Convertido, Perdido e
 *    Opt-out), direto na coleção (sem os ganchos do modelo).
 * 2. Índices únicos de lead ativo: REMOVE os antigos (filtro por `etapa: { $in: [...] }`) e só então
 *    cria os novos (filtro `emAndamento: true`), como o `funnel-lead-entries`. Os novos têm as MESMAS
 *    chaves dos antigos (`{ companyId, clientId }`/`{ companyId, contactId }`), e o MongoDB recusa (antes
 *    da 7.3) dois índices com as mesmas chaves e filtro diferente — criar antes de remover falharia.
 *    Fica uma janela curta sem a unicidade. Se a criação falhar (ex.: leads abertos duplicados), o erro
 *    vai para o log e o próximo boot tenta de novo.
 * 3. `funnel.columns.edit` entra UMA vez no Gerente (o Administrador tem pelo coringa), com marcador em
 *    `schema_migrations`: se o Admin tirar depois, não volta. Auditado.
 */

const GRANTS_MARKER = "funnel-columns:grants"
const AUDIT_USER = "system-migration"
export const FUNNEL_COLUMNS_KEYS = ["funnel.columns.edit"] as const
const GRANT_TO = ["gerente"]

export async function backfillLeadOpenFlag(): Promise<{ abertos: number; fechados: number }> {
    const collection = Lead.collection
    const closed = await collection.updateMany({ emAndamento: { $exists: false }, etapa: { $in: [...CLOSED_STAGES] } }, { $set: { emAndamento: false } })
    const open = await collection.updateMany({ emAndamento: { $exists: false } }, { $set: { emAndamento: true } })
    return { abertos: open.modifiedCount ?? 0, fechados: closed.modifiedCount ?? 0 }
}

/** Remove os índices antigos (mesmas chaves dos novos) e só então cria os novos. */
export async function swapLeadOpenIndexes(): Promise<{ removidos: string[]; criados: boolean }> {
    const collection = Lead.collection
    const before = new Set((await collection.indexes().catch(() => [])).map((index) => index.name))
    const removidos: string[] = []
    for (const legacy of LEGACY_ACTIVE_LEAD_INDEXES) {
        if (!before.has(legacy)) continue
        await collection.dropIndex(legacy)
        removidos.push(legacy)
    }
    await Lead.createIndexes()
    const after = new Set((await collection.indexes().catch(() => [])).map((index) => index.name))
    const criados = after.has(ACTIVE_LEAD_PER_CLIENT_INDEX) && after.has(ACTIVE_LEAD_PER_CONTACT_INDEX)
    if (!criados) logger.error({ indexes: [...after] }, "[migration] Índices novos de lead ativo ausentes: sem unicidade de lead aberto até o próximo boot")
    return { removidos, criados }
}

export async function grantFunnelColumnsPermission(): Promise<{ perfisAtualizados: number } | null> {
    const db = mongoose.connection.db
    if (!db) return null
    const markers = db.collection<{ _id: string; em: Date }>("schema_migrations")
    if (await markers.findOne({ _id: GRANTS_MARKER })) return null
    // Sem perfis (o bootstrap ainda não rodou): tenta de novo no próximo boot.
    if ((await Role.estimatedDocumentCount()) === 0) return null
    const roles = await Role.find({ slug: { $in: GRANT_TO }, permissoes: { $ne: WILDCARD } })
        .select({ _id: 1, permissoes: 1 })
        .lean()
    let perfisAtualizados = 0
    for (const role of roles) {
        const atuais = (role.permissoes ?? []).map(String)
        const novas = withPermissionDependencies([...atuais, ...FUNNEL_COLUMNS_KEYS]).filter((key) => !atuais.includes(key))
        if (!novas.length) continue
        const result = await Role.updateOne({ _id: role._id }, { $addToSet: { permissoes: { $each: novas } } })
        if (!result.modifiedCount) continue
        perfisAtualizados += 1
        await recordAudit({ userId: AUDIT_USER, entidade: "Perfil", entidadeId: String(role._id), acao: "ATUALIZAR", antes: { permissoes: [] }, depois: { permissoes: novas } })
    }
    await markers.updateOne({ _id: GRANTS_MARKER }, { $setOnInsert: { em: new Date() } }, { upsert: true })
    if (perfisAtualizados) logger.info({ perfisAtualizados }, "[migration] Configuração do funil: perfis ajustados")
    return { perfisAtualizados }
}

export const funnelColumnsMigration: Migration = {
    name: "funnel-columns",
    async run() {
        try {
            const result = await backfillLeadOpenFlag()
            if (result.abertos || result.fechados) logger.info(result, "[migration] Leads: situação em andamento preenchida")
            const { removidos } = await swapLeadOpenIndexes()
            if (removidos.length) logger.info({ removidos }, "[migration] Índices antigos de lead ativo removidos")
        } catch (err) {
            logger.error({ err }, "[migration] Falha ao preparar os leads para o funil configurável")
        }
        try {
            await grantFunnelColumnsPermission()
        } catch (err) {
            logger.error({ err }, "[migration] Falha ao conceder a permissão de configurar o funil")
        }
    },
}
