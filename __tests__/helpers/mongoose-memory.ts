import { vi } from 'vitest'
import mongoose, { Types, type Model } from 'mongoose'
import { applyUpdate as applyBasicUpdate } from './mongo-memory'
import { matchesFilter, sortDocs } from './mongo-filter'

/**
 * Todos os models Mongoose reais sobre um banco em memória, para exercitar um fluxo inteiro sem MongoDB: valida pelo
 * schema ao criar, respeita os índices únicos declarados e desfaz as gravações de uma transação que falhou. Não reproduz
 * concorrência: disputa entre transações continua nos testes `*-mongo.integration`.
 * Uso: `installMongooseMemory()` no `beforeEach` (com `vi.restoreAllMocks()` no `afterEach`) e
 * `vi.mock('@/lib/db/transaction', async () => ({ inTransaction: (await import('<caminho>/mongoose-memory')).memoryTransaction }))`.
 */

type Doc = Record<string, unknown>
type AnyModel = Model<never>

const store = new Map<string, Doc[]>()
const failures: Array<{ model: string; method: string }> = []

const table = (name: string) => {
  if (!store.has(name)) store.set(name, [])
  return store.get(name)!
}
const isPlain = (value: unknown): value is Doc => Boolean(value) && typeof value === 'object' && !Array.isArray(value) && !(value instanceof Date) && !('_bsontype' in (value as object))
/** Cópia que preserva `ObjectId` e datas (o `structuredClone` perde o tipo do `ObjectId`). */
function clone<T>(value: T): T {
  if (Array.isArray(value)) return value.map(clone) as T
  if (isPlain(value)) return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, clone(item)])) as T
  return value
}

export const rows = (model: { modelName: string }) => table(model.modelName)
export function seed(model: { modelName: string }, doc: Doc): Doc {
  const row = { _id: new Types.ObjectId(), ...clone(doc) }
  table(model.modelName).push(row)
  return row
}
/** A próxima chamada deste método do model falha, uma vez. */
export const failNext = (model: { modelName: string }, method: string) => failures.push({ model: model.modelName, method })

export async function memoryTransaction<T>(run: (session: undefined) => Promise<T>): Promise<T> {
  const before = new Map([...store].map(([name, docs]) => [name, clone(docs)]))
  try {
    return await run(undefined)
  } catch (error) {
    store.clear()
    for (const [name, docs] of before) store.set(name, docs)
    throw error
  }
}

function applyUpdate(doc: Doc, update: Doc, inserting = false) {
  const { $addToSet, $push, $pull, $unset, _auditContext: _audit, ...basic } = clone(update) as Record<string, Doc | undefined>
  if ($pull || $unset) throw new Error('Operador não suportado no banco em memória')
  applyBasicUpdate(doc, basic as Doc, inserting)
  for (const [key, value] of Object.entries({ ...$addToSet, ...$push })) {
    const list = (doc[key] ??= []) as unknown[]
    if (!$addToSet || !(key in $addToSet) || !list.some((item) => String(item) === String(value))) list.push(value)
  }
}

function assertUnique(model: AnyModel, doc: Doc) {
  for (const [keys, options] of model.schema.indexes()) {
    if (!options?.unique) continue
    const partial = (options.partialFilterExpression ?? {}) as Doc
    if (!matchesFilter(doc, partial)) continue
    const same = table(model.modelName).some((other) => other !== doc && matchesFilter(other, partial) && Object.keys(keys).every((key) => matchesFilter(other, { [key]: doc[key] ?? null })))
    if (same) throw Object.assign(new Error(`E11000 duplicate key: ${model.modelName}`), { code: 11000 })
  }
}

function insert(model: AnyModel, doc: Doc) {
  const row = { ...clone(doc), _id: doc._id ?? new Types.ObjectId() }
  assertUnique(model, row)
  table(model.modelName).push(row)
  return row
}

function upserted(filter: Doc, update: Doc): Doc {
  const doc: Doc = {}
  for (const [key, value] of Object.entries(filter)) if (!key.startsWith('$') && !isPlain(value)) applyBasicUpdate(doc, { $set: { [key]: value } })
  applyUpdate(doc, update, true)
  return doc
}

interface Query extends PromiseLike<unknown> {
  select: () => Query
  session: () => Query
  sort: (value: Record<string, 1 | -1>) => Query
  limit: (value: number) => Query
  lean: () => Query
}
function query(run: (options: { sort: Record<string, 1 | -1> | null; limit: number }) => unknown): Query {
  const options = { sort: null as Record<string, 1 | -1> | null, limit: Infinity }
  let result: Promise<unknown> | null = null
  const execute = () => (result ??= Promise.resolve().then(() => clone(run(options))))
  const chain: Query & { catch: Promise<unknown>['catch'] } = {
    select: () => chain,
    session: () => chain,
    sort: (value) => ((options.sort = value), chain),
    limit: (value) => ((options.limit = value), chain),
    lean: () => chain,
    then: (ok, fail) => execute().then(ok, fail),
    catch: (fail) => execute().catch(fail),
  }
  return chain
}

export function installMongooseMemory() {
  store.clear()
  failures.length = 0
  const find = (model: AnyModel, filter: Doc = {}) => table(model.modelName).filter((doc) => matchesFilter(doc, filter))
  const update = (model: AnyModel, filter: Doc, change: Doc, options: { upsert?: boolean } | undefined, many: boolean) => {
    const found = find(model, filter).slice(0, many ? undefined : 1)
    for (const doc of found) {
      applyUpdate(doc, change)
      assertUnique(model, doc)
    }
    const created = found.length === 0 && options?.upsert ? insert(model, upserted(filter, change)) : null
    return { rows: created ? [created] : found, matchedCount: found.length, modifiedCount: found.length, upsertedCount: created ? 1 : 0 }
  }
  const pick = (doc: Doc, path: string) => path.split('.').reduce<unknown>((value, key) => (value as Doc | null | undefined)?.[key], doc)

  const methods: Record<string, (model: AnyModel, ...args: never[]) => unknown> = {
    find: (model, filter: Doc) => query(({ sort, limit }) => (sort ? sortDocs(find(model, filter), sort) : find(model, filter)).slice(0, limit)),
    findOne: (model, filter: Doc) => query(({ sort }) => (sort ? sortDocs(find(model, filter), sort) : find(model, filter))[0] ?? null),
    findById: (model, id: unknown) => query(() => find(model, { _id: id })[0] ?? null),
    exists: (model, filter: Doc) => query(() => find(model, filter)[0] ?? null),
    countDocuments: (model, filter: Doc) => query(() => find(model, filter).length),
    distinct: (model, path: string, filter: Doc) => query(() => [...new Map(find(model, filter).flatMap((doc) => pick(doc, path) ?? []).map((value) => [String(value), value])).values()]),
    findOneAndUpdate: (model, filter: Doc, change: Doc, options?: { upsert?: boolean }) => query(() => update(model, filter, change, options, false).rows[0] ?? null),
    updateOne: (model, filter: Doc, change: Doc, options?: { upsert?: boolean }) => query(() => update(model, filter, change, options, false)),
    updateMany: (model, filter: Doc, change: Doc) => query(() => update(model, filter, change, undefined, true)),
    deleteOne: (model, filter: Doc) => query(() => ({ deletedCount: find(model, filter).slice(0, 1).map((doc) => table(model.modelName).splice(table(model.modelName).indexOf(doc), 1)).length })),
    deleteMany: (model, filter: Doc) => query(() => ({ deletedCount: find(model, filter).map((doc) => table(model.modelName).splice(table(model.modelName).indexOf(doc), 1)).length })),
    create: async (model, input: Doc | Doc[]) => {
      const created = []
      for (const item of Array.isArray(input) ? input : [input]) created.push(await new model(item as never).save())
      return Array.isArray(input) ? created : created[0]
    },
  }
  const replace = vi.spyOn as unknown as (target: object, method: string) => { mockImplementation: (run: unknown) => void }
  for (const [name, method] of Object.entries(methods)) {
    replace(mongoose.Model, name).mockImplementation(function (this: AnyModel, ...args: never[]) {
      const failing = failures.findIndex((item) => item.model === this.modelName && item.method === name)
      if (failing < 0) return method(this, ...args)
      failures.splice(failing, 1)
      return query(() => {
        throw new Error(`Falha simulada em ${this.modelName}.${name}`)
      })
    })
  }
  replace(mongoose.Model.prototype, 'save').mockImplementation(async function (this: mongoose.Document) {
    await this.validate()
    insert(this.constructor as AnyModel, this.toObject() as Doc)
    return this
  })
}
