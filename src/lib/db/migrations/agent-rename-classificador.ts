import mongoose, { Types, type mongo } from "mongoose"
import { recordAudit } from "@/lib/audit/record"
import { runAfterResponse } from "@/lib/after-response"
import { CampaignRecipient } from "@/lib/db/models/CampaignRecipient"
import { ClassificadorAffinity } from "@/lib/db/models/ClassificadorAffinity"
import { ClassificadorClassChange } from "@/lib/db/models/ClassificadorClassChange"
import { ClassificadorExplanation } from "@/lib/db/models/ClassificadorExplanation"
import { ClassificadorSettings } from "@/lib/db/models/ClassificadorSettings"
import { Client } from "@/lib/db/models/Client"
import { CLASSIFICADOR_JOB_ID, DEFAULT_CRON_JOBS } from "@/lib/integrations/catalog"
import { logger } from "@/lib/logger"
import { GRANTS_MARKER, PURCHASES_MARKER } from "./classificador"
import type { Migration } from "./index"

/**
 * ZC-48: o "Agente Garimpeiro" passou a se chamar "Agente Classificador" — nome, identificadores e dados gravados. É o
 * ÚNICO arquivo de código com o nome antigo (para achar o dado). Ficam como histórico: `audit_logs` (capped), os logs
 * (`integration_logs`, `mcp_call_logs`, `agent_sessions`), as conversas do assistente (`assistant_messages`) e textos escritos por pessoas.
 * Idempotente: cada passo aceita os dois nomes convivendo (instância antiga gravando durante o deploy) e roda de novo
 * a cada processo até 24 h depois da primeira conclusão sem falha (marcador `classificador:renomeado`). Roda ANTES de `classificador` (o marcador da concessão única precisa estar renomeado).
 */

export const OLD = "garimpeiro"
export const NEW = "classificador"
const AUDIT_USER = "system-migration"
const OLD_JOB_ID = `${OLD}-classificar`
export const OLD_MARKERS: ReadonlyArray<readonly [string, string]> = [
    [`${OLD}:grants`, GRANTS_MARKER],
    [`${OLD}:compras-crm`, PURCHASES_MARKER],
]
export const RECLASSIFY_MARKER = `${NEW}:reclassificar`
/** Conclusão sem falha; depois de `DONE_WINDOW_MS` (janela do deploy com instância antiga) a migração deixa de rodar. */
export const DONE_MARKER = `${NEW}:renomeado`
export const DONE_WINDOW_MS = 24 * 60 * 60 * 1000
const COLLECTIONS = ["settings", "affinities", "class_changes", "explanations"] as const
export const RENAMED_FIELDS: ReadonlyArray<readonly [string, string]> = [
    ["clients", OLD],
    ["campaign_recipients", OLD],
    ["campaigns", `segmento.filtros.${OLD}`],
    ["audience_presets", `filtros.${OLD}`],
]
const REPORT_TYPES = [`${OLD}_oportunidades`, `${OLD}_resultados`] as const
const AI_FEATURES = [OLD, `${OLD}-explanation`, `${OLD}-weights`, `${OLD}-affinities`] as const

/** Identificador técnico (chave, id, rota, nome de ferramenta): troca o prefixo antigo pelo novo. */
export const renameId = (value: string): string => value.replaceAll(OLD, NEW)

/** Texto (guias): troca o nome do agente em todas as strings, mantendo a forma. */
export function renameAgentText<T>(value: T): T {
    if (typeof value === "string") return value.replaceAll("GARIMPEIRO", "CLASSIFICADOR").replaceAll("Garimpeiro", "Classificador").replaceAll(OLD, NEW) as T
    if (Array.isArray(value)) return value.map((item) => renameAgentText(item)) as T
    if (value && typeof value === "object" && !(value instanceof Date) && !(value instanceof Types.ObjectId)) {
        return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([key, inner]) => [renameAgentText(key), renameAgentText(inner)])) as T
    }
    return value
}

type Db = mongo.Db

const database = (): Db | null => (mongoose.connection.db as unknown as Db | undefined) ?? null
const unique = (items: string[]) => [...new Set(items)]
const withoutKeys = (doc: Record<string, unknown>, ...keys: string[]): Record<string, unknown> => Object.fromEntries(Object.entries(doc).filter(([key]) => !keys.includes(key)))

/** Marcadores das migrações do agente (`schema_migrations`): sem isso, a concessão única de permissões rodaria de novo. */
export async function renameMarkers(db: Db): Promise<number> {
    const markers = db.collection<{ _id: string; em?: Date }>("schema_migrations")
    let renamed = 0
    for (const [from, to] of OLD_MARKERS) {
        const old = await markers.findOne({ _id: from })
        if (!old) continue
        if (!(await markers.findOne({ _id: to }))) await markers.insertOne({ _id: to, em: old.em ?? new Date() })
        await markers.deleteOne({ _id: from })
        renamed += 1
    }
    return renamed
}

/** Perfis globais e da empresa: `<antigo>.*` → `classificador.*`, sem duplicar, auditado. */
export async function renameRolePermissions(db: Db): Promise<number> {
    const roles = await db.collection("roles").find({ permissoes: { $regex: `^${OLD}\\.` } }).project({ _id: 1, companyId: 1, permissoes: 1 }).toArray()
    let updated = 0
    for (const role of roles) {
        const before = ((role.permissoes ?? []) as unknown[]).map(String)
        const after = unique(before.map((key) => (key.startsWith(`${OLD}.`) ? renameId(key) : key)))
        const result = await db.collection("roles").updateOne({ _id: role._id }, { $set: { permissoes: after } })
        if (!result.modifiedCount) continue
        updated += 1
        await recordAudit({
            ...(role.companyId ? { companyId: role.companyId as Types.ObjectId } : {}),
            userId: AUDIT_USER,
            entidade: "Perfil",
            entidadeId: String(role._id),
            acao: "ATUALIZAR",
            antes: { permissoes: before.filter((key) => key.startsWith(`${OLD}.`)) },
            depois: { permissoes: after.filter((key) => key.startsWith(`${NEW}.`)) },
        })
    }
    return updated
}

/** Usos de IA (`ai_feature_settings`): o documento muda de id preservando a configuração; o novo, se já existir, vale. */
export async function renameAiFeatures(db: Db): Promise<string[]> {
    const settings = db.collection("ai_feature_settings")
    const changed: string[] = []
    for (const from of AI_FEATURES) {
        const doc = await settings.findOne({ feature: from })
        if (!doc) continue
        const to = renameId(from)
        if (await settings.findOne({ feature: to })) await settings.deleteOne({ _id: doc._id })
        else await settings.updateOne({ _id: doc._id }, { $set: { feature: to, updatedBy: "system", updatedAt: new Date() } })
        await recordAudit({ userId: AUDIT_USER, entidade: "UsoIA", entidadeId: to, acao: "ATUALIZAR", antes: { feature: from }, depois: { feature: to } })
        changed.push(to)
    }
    return changed
}

/** Ferramentas desligadas e confirmações do Agente Assistente: sem isso, a desligada voltaria ligada com o nome novo. */
export async function renameAssistantTools(db: Db): Promise<boolean> {
    const settings = db.collection("ai_feature_settings")
    const doc = await settings.findOne({ feature: "assistant" })
    const current = (doc?.settings ?? null) as { disabledTools?: unknown; confirmationOverrides?: unknown } | null
    if (!doc || !current) return false
    const disabled = Array.isArray(current.disabledTools) ? current.disabledTools.map(String) : []
    const overrides = current.confirmationOverrides && typeof current.confirmationOverrides === "object" ? (current.confirmationOverrides as Record<string, boolean>) : {}
    if (!disabled.some((name) => name.includes(OLD)) && !Object.keys(overrides).some((name) => name.includes(OLD))) return false
    const nextDisabled = unique(disabled.map(renameId))
    const nextOverrides = Object.fromEntries(Object.entries(overrides).map(([name, value]) => [renameId(name), value]))
    await settings.updateOne({ _id: doc._id }, { $set: { "settings.disabledTools": nextDisabled, "settings.confirmationOverrides": nextOverrides, updatedBy: "system", updatedAt: new Date() } })
    await recordAudit({
        userId: AUDIT_USER,
        entidade: "UsoIA",
        entidadeId: "assistant",
        acao: "ATUALIZAR",
        antes: { disabledTools: disabled, confirmationOverrides: overrides },
        depois: { disabledTools: nextDisabled, confirmationOverrides: nextOverrides },
    })
    return true
}

/** Domínios liberados dos tokens pessoais do MCP. */
export async function renameTokenDomains(db: Db): Promise<number> {
    const tokens = await db.collection("personal_api_tokens").find({ dominios: OLD }).project({ _id: 1, dominios: 1 }).toArray()
    let updated = 0
    for (const token of tokens) {
        const dominios = unique(((token.dominios ?? []) as unknown[]).map(String).map((item) => (item === OLD ? NEW : item)))
        const result = await db.collection("personal_api_tokens").updateOne({ _id: token._id }, { $set: { dominios } })
        updated += result.modifiedCount
    }
    return updated
}

/** Rotina salva nos Crons (id e rótulo novos, mesmo agendamento) e o estado de execução dela. */
export async function renameCronJob(db: Db): Promise<{ configs: number; state: number }> {
    const label = DEFAULT_CRON_JOBS.find((job) => job.id === CLASSIFICADOR_JOB_ID)?.label ?? CLASSIFICADOR_JOB_ID
    const integrations = db.collection("integration_configs")
    let configs = 0
    for (const doc of await integrations.find({ "publicValues.jobs.id": OLD_JOB_ID }).project({ _id: 1, "publicValues.jobs": 1 }).toArray()) {
        const jobs = ((doc.publicValues as { jobs?: Array<Record<string, unknown>> } | undefined)?.jobs ?? []).filter(Boolean)
        const hasNew = jobs.some((job) => job.id === CLASSIFICADOR_JOB_ID)
        const next = hasNew ? jobs.filter((job) => job.id !== OLD_JOB_ID) : jobs.map((job) => (job.id === OLD_JOB_ID ? { ...job, id: CLASSIFICADOR_JOB_ID, label } : job))
        const result = await integrations.updateOne({ _id: doc._id }, { $set: { "publicValues.jobs": next } })
        configs += result.modifiedCount
    }
    const states = db.collection("integration_cron_jobs")
    let state = 0
    if (await states.findOne({ jobId: OLD_JOB_ID })) {
        if (await states.findOne({ jobId: CLASSIFICADOR_JOB_ID })) await states.deleteOne({ jobId: OLD_JOB_ID })
        else await states.updateOne({ jobId: OLD_JOB_ID }, { $set: { jobId: CLASSIFICADOR_JOB_ID } })
        state = 1
    }
    return { configs, state }
}

/** Coleções do agente: renomeia (índices vêm junto); com as duas preenchidas, copia o que falta e apaga a antiga. */
export async function renameCollections(db: Db): Promise<string[]> {
    const renamed: string[] = []
    for (const suffix of COLLECTIONS) {
        const from = `${OLD}_${suffix}`
        const to = `${NEW}_${suffix}`
        if ((await db.listCollections({ name: from }).toArray()).length === 0) continue
        const targetExists = (await db.listCollections({ name: to }).toArray()).length > 0
        const targetCount = targetExists ? await db.collection(to).countDocuments({}) : 0
        if (targetCount === 0) {
            await db.renameCollection(from, to, { dropTarget: true })
        } else {
            const docs = await db.collection(from).find({}).toArray()
            if (docs.length) await db.collection(to).bulkWrite(docs.map(({ _id, ...rest }) => ({ updateOne: { filter: { _id }, update: { $setOnInsert: rest }, upsert: true } })), { ordered: false })
            await db.collection(from).drop()
        }
        renamed.push(to)
    }
    await Promise.all([ClassificadorSettings.createIndexes(), ClassificadorAffinity.createIndexes(), ClassificadorClassChange.createIndexes(), ClassificadorExplanation.createIndexes()])
    return renamed
}

/** Campos (`$rename` leva o valor inteiro, inclusive `null`); onde os dois existem, vale o novo. Índices recriados. */
export async function renameFields(db: Db): Promise<Record<string, number>> {
    const counts: Record<string, number> = {}
    for (const [collection, field] of RENAMED_FIELDS) {
        const target = renameId(field)
        const moved = await db.collection(collection).updateMany({ [field]: { $exists: true }, [target]: { $exists: false } }, { $rename: { [field]: target } })
        const cleaned = await db.collection(collection).updateMany({ [field]: { $exists: true } }, { $unset: { [field]: "" } })
        counts[collection] = moved.modifiedCount + cleaned.modifiedCount
    }
    for (const collection of ["clients", "campaign_recipients"]) {
        if ((await db.listCollections({ name: collection }).toArray()).length === 0) continue
        const indexes = (await db.collection(collection).indexes()) as Array<{ name?: string; key: Record<string, unknown> }>
        for (const index of indexes) {
            if (index.name && Object.keys(index.key).some((key) => key === OLD || key.startsWith(`${OLD}.`))) await db.collection(collection).dropIndex(index.name)
        }
    }
    await Promise.all([Client.createIndexes(), CampaignRecipient.createIndexes()])
    return counts
}

/** Tipo dos relatórios gerados (os filtros gravados são rótulo/valor da tela, sem o nome) e o uso nos logs de consumo de IA. */
export async function renameReportsAndUsage(db: Db): Promise<{ reports: number; usage: number }> {
    let reports = 0
    for (const from of REPORT_TYPES) {
        reports += (await db.collection("report_files").updateMany({ tipo: from }, { $set: { tipo: renameId(from) } })).modifiedCount
    }
    let usage = 0
    for (const from of AI_FEATURES) usage += (await db.collection("ai_usage_logs").updateMany({ feature: from }, { $set: { feature: renameId(from) } })).modifiedCount
    return { reports, usage }
}

/**
 * Guias (a rota é imutável e única entre os não arquivados): o guia da rota antiga é recriado na nova, com rascunho,
 * versões e "já viu" copiados (texto com o nome novo), e o antigo é arquivado. Se a rota nova já tem guia, só arquiva.
 */
export async function renameGuides(db: Db): Promise<number> {
    const guides = db.collection("guides")
    let moved = 0
    for (const guide of await guides.find({ rota: { $regex: OLD }, arquivado: false }).toArray()) {
        const rota = renameId(String(guide.rota))
        if (!(await guides.findOne({ rota, arquivado: false }))) {
            const now = new Date()
            const oldId = guide._id
            const newId = new Types.ObjectId()
            const copy = withoutKeys(guide, "_id", "fabrica")
            await guides.insertOne({ ...copy, _id: newId, rota, rascunho: renameAgentText(copy.rascunho ?? null), rev: 0, alvosAusentes: [], createdAt: now, updatedAt: now })
            const versions = await db.collection("guide_versions").find({ guideId: oldId }).toArray()
            if (versions.length) await db.collection("guide_versions").insertMany(versions.map((version) => ({ ...withoutKeys(version, "_id"), guideId: newId, conteudo: renameAgentText(version.conteudo), notas: renameAgentText(String(version.notas ?? "")) })))
            const views = await db.collection("guide_views").find({ guideId: oldId }).toArray()
            if (views.length) await db.collection("guide_views").insertMany(views.map((view) => ({ ...withoutKeys(view, "_id"), guideId: newId })))
            await recordAudit({ userId: AUDIT_USER, entidade: "Guia", entidadeId: String(newId), acao: "CRIAR", antes: { guideId: String(oldId), rota: guide.rota }, depois: { rota, versoes: versions.length } })
        }
        await guides.updateOne({ _id: guide._id }, { $set: { arquivado: true, ativo: false, updatedAt: new Date() } })
        moved += 1
    }
    return moved
}

let reclassifyScheduled = false

/** Reclassificação de conferência, uma vez (marcador), depois da resposta: usa serviços com `dbConnect()`. */
export async function scheduleReclassification(db: Db): Promise<boolean> {
    if (reclassifyScheduled || (await db.collection<{ _id: string }>("schema_migrations").findOne({ _id: RECLASSIFY_MARKER }))) return false
    reclassifyScheduled = true
    runAfterResponse(`${NEW}-reclassificar`, async () => {
        try {
            const { classifyAllCompanies } = await import("@/features/classificador/services/classification-service")
            const summary = await classifyAllCompanies()
            await db.collection<{ _id: string; em: Date }>("schema_migrations").updateOne({ _id: RECLASSIFY_MARKER }, { $setOnInsert: { em: new Date() } }, { upsert: true })
            logger.info({ summary }, "[migration] Base reclassificada depois da renomeação do Agente Classificador")
        } finally {
            reclassifyScheduled = false
        }
    })
    return true
}

async function step<T>(name: string, run: () => Promise<T>): Promise<T | null> {
    try {
        return await run()
    } catch (err) {
        logger.error({ err, step: name }, "[migration] Falha na renomeação do Agente Classificador")
        return null
    }
}

/** Concluída sem falha (marcador) e passada a janela do deploy: o boot não varre mais `clients` e `campaign_recipients`. */
export async function renameFinished(db: Db, now: Date = new Date()): Promise<boolean> {
    const marker = await db.collection<{ _id: string; em?: Date }>("schema_migrations").findOne({ _id: DONE_MARKER })
    return Boolean(marker?.em && now.getTime() - new Date(marker.em).getTime() >= DONE_WINDOW_MS)
}

export const agentRenameClassificadorMigration: Migration = {
    name: "agent-rename-classificador",
    async run() {
        const db = database()
        if (!db || (await renameFinished(db))) return
        const result = {
            markers: await step("markers", () => renameMarkers(db)),
            roles: await step("roles", () => renameRolePermissions(db)),
            features: await step("ai-features", () => renameAiFeatures(db)),
            assistant: await step("assistant-tools", () => renameAssistantTools(db)),
            tokens: await step("token-domains", () => renameTokenDomains(db)),
            cron: await step("cron", () => renameCronJob(db)),
            collections: await step("collections", () => renameCollections(db)),
            fields: await step("fields", () => renameFields(db)),
            reports: await step("reports-usage", () => renameReportsAndUsage(db)),
            guides: await step("guides", () => renameGuides(db)),
        }
        await step("reclassify", () => scheduleReclassification(db))
        const changed = Object.values(result).some((value) => (typeof value === "number" ? value > 0 : Array.isArray(value) ? value.length > 0 : value === true || (value !== null && typeof value === "object" && Object.values(value).some((n) => Number(n) > 0))))
        if (changed) logger.info(result, "[migration] Agente Garimpeiro renomeado para Agente Classificador nos dados gravados")
        // Só com todos os passos sem falha; a janela começa na primeira conclusão e cobre instâncias antigas do deploy.
        if (Object.values(result).every((value) => value !== null)) {
            await step("done-marker", () => db.collection<{ _id: string; em: Date }>("schema_migrations").updateOne({ _id: DONE_MARKER }, { $setOnInsert: { em: new Date() } }, { upsert: true }))
        }
    },
}
