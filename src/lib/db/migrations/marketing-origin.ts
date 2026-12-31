import type { Model } from "mongoose"
import { Lead } from "@/lib/db/models/Lead"
import { MarketingConsent } from "@/lib/db/models/MarketingConsent"
import { MarketingEvidence } from "@/lib/db/models/MarketingEvidence"
import { MarketingInteraction } from "@/lib/db/models/MarketingInteraction"
import { MarketingSettings } from "@/lib/db/models/MarketingSettings"
import { Message } from "@/lib/db/models/Message"
import type { Migration } from "./index"

/**
 * Índices da origem publicitária (ZC-93), criados e aguardados no boot: a unicidade da interação por mensagem e da
 * configuração por empresa é o que impede duplicar na reentrega. Um índice equivalente (mesma chave, unicidade e filtro)
 * já presente com outro nome é aceito — o Mongo recusaria criar outro igual. Idempotente. O saneamento das mensagens
 * antigas roda em lotes na rotina de Marketing, não aqui.
 */
interface IndexInfo {
    name?: string
    key?: Record<string, unknown>
    unique?: boolean
    partialFilterExpression?: Record<string, unknown>
    expireAfterSeconds?: number
}
type IndexKey = Record<string, 1 | -1>
export interface IndexSpec {
    key: IndexKey
    unique?: true
    partialFilterExpression?: Record<string, unknown>
    expireAfterSeconds?: number
}

export function isEquivalentIndex(index: IndexInfo, spec: IndexSpec): boolean {
    return (
        JSON.stringify(Object.entries(index.key ?? {})) === JSON.stringify(Object.entries(spec.key)) &&
        Boolean(index.unique) === Boolean(spec.unique) &&
        JSON.stringify(index.partialFilterExpression ?? null) === JSON.stringify(spec.partialFilterExpression ?? null)
    )
}

/** O índice declarado com expiração precisa dela no banco: sem isso, nada vencido é apagado. */
const hasDeclaredExpiry = (index: IndexInfo, spec: IndexSpec) => spec.expireAfterSeconds === undefined || index.expireAfterSeconds === spec.expireAfterSeconds

const NAMESPACE_NOT_FOUND = 26

async function listIndexes(model: Model<never>): Promise<IndexInfo[]> {
    try {
        return (await model.collection.listIndexes().toArray()) as IndexInfo[]
    } catch (error) {
        if ((error as { code?: number }).code === NAMESPACE_NOT_FOUND) return []
        throw error
    }
}

/**
 * Muda a expiração no próprio índice (`collMod`, MongoDB 5.1 ou mais novo). Remover e recriar não serve: outro processo no
 * boot, com uma leitura antiga, apagaria o índice já corrigido.
 */
async function setExpiry(model: Model<never>, name: string, expireAfterSeconds: number): Promise<void> {
    const { db } = model.db
    if (!db) throw new Error("Banco não conectado")
    await db.command({ collMod: model.collection.collectionName, index: { name, expireAfterSeconds } })
}

/** Os índices declarados nos modelos de Marketing, mais os dos campos novos de `leads` e `messages`. */
export function specsOf(model: Model<never>, only?: (key: IndexKey) => boolean): IndexSpec[] {
    return model.schema.indexes().flatMap(([key, options]) => {
        const indexKey = key as IndexKey
        if (only && !only(indexKey)) return []
        const { unique, partialFilterExpression, expireAfterSeconds } = options as Omit<IndexInfo, "key">
        return [{ key: indexKey, ...(unique ? { unique: true as const } : {}), ...(partialFilterExpression ? { partialFilterExpression } : {}), ...(expireAfterSeconds !== undefined ? { expireAfterSeconds } : {}) }]
    })
}

export const hasField = (pattern: RegExp) => (key: IndexKey) => Object.keys(key).some((field) => pattern.test(field))

export function marketingIndexPlan(): Array<{ model: Model<never>; specs: IndexSpec[] }> {
    const models = [MarketingSettings, MarketingInteraction, MarketingEvidence, MarketingConsent] as unknown as Model<never>[]
    return [
        ...models.map((model) => ({ model, specs: specsOf(model) })),
        { model: Lead as unknown as Model<never>, specs: specsOf(Lead as unknown as Model<never>, hasField(/^(mensagemOrigemId|mensagensAbsorvidas|leadsAbsorvidos|origemMarketing)/)) },
        { model: Message as unknown as Model<never>, specs: specsOf(Message as unknown as Model<never>, hasField(/^marketing\./)) },
    ]
}

/** Cria e aguarda o que falta; índice equivalente com outro nome é aceito, e o que está sem a expiração declarada é ajustado no lugar. */
export async function ensureIndexes(plan: Array<{ model: Model<never>; specs: IndexSpec[] }>): Promise<void> {
    for (const { model, specs } of plan) {
        const existing = await listIndexes(model)
        for (const { key, ...options } of specs) {
            const spec = { key, ...options }
            const equivalent = existing.filter((index) => isEquivalentIndex(index, spec))
            if (equivalent.some((index) => hasDeclaredExpiry(index, spec))) continue
            const outdated = equivalent[0]?.name
            if (outdated && spec.expireAfterSeconds !== undefined) await setExpiry(model, outdated, spec.expireAfterSeconds)
            else await model.collection.createIndex(key, options)
        }
    }
}

export const marketingOriginMigration: Migration = {
    name: "marketing-origin",
    run: () => ensureIndexes(marketingIndexPlan()),
}
