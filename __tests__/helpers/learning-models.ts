/* eslint-disable @typescript-eslint/no-explicit-any -- modelo falso de teste: documentos sem esquema */
import { Types } from 'mongoose'
import { matchesFilter, sortDocs } from './mongo-filter'

/**
 * Modelos em memória do Aprender para os testes de serviço: `find`/`findOne` encadeáveis, `exists`, `updateOne`/`updateMany`
 * ($set, $max, $setOnInsert, $addToSet (com `$each`; subdocumentos comparam campo a campo), $pull (valor, `$in` ou condição sobre
 * subdocumento, vários campos por vez); `upsert`), `findOneAndUpdate` (devolve o estado anterior, como o Mongo com
 * `returnDocument: 'before'`), `bulkWrite`, `deleteMany` (com `deletedCount`), `aggregate` ($match + $group/$sum) e índices únicos (E11000).
 */

type Doc = Record<string, any>

interface Unique {
  field: string
  /** Índice parcial: só vale para linhas em que isto é verdadeiro. */
  when?: (row: Doc) => boolean
}

const clone = <T,>(value: T): T => (value instanceof Types.ObjectId ? value : Array.isArray(value) ? (value.map(clone) as T) : value && typeof value === 'object' && !(value instanceof Date) ? (Object.fromEntries(Object.entries(value as Doc).map(([k, v]) => [k, clone(v)])) as T) : value)

/** Igualdade de valores do `$addToSet`: ObjectId e primitivos pelo texto; subdocumentos campo a campo. */
function sameValue(a: unknown, b: unknown): boolean {
  const plain = (value: unknown) => Boolean(value) && typeof value === 'object' && !(value instanceof Types.ObjectId) && !(value instanceof Date)
  if (plain(a) && plain(b)) {
    const left = Object.entries(a as Doc)
    return left.length === Object.keys(b as Doc).length && left.every(([key, value]) => sameValue(value, (b as Doc)[key]))
  }
  return String(a) === String(b)
}

/** `$pull` por condição: objeto simples que não é ObjectId nem `{ $in }` (esse tira valores, não subdocumentos). */
function isSubdocCondition(value: unknown): boolean {
  return Boolean(value) && typeof value === 'object' && !(value instanceof Types.ObjectId) && !(value instanceof Date) && !Array.isArray(value) && !('$in' in (value as Doc))
}

function duplicateError(field: string) {
  return Object.assign(new Error('E11000 duplicate key'), { code: 11000, keyPattern: { [field]: 1 } })
}

export function createFakeModel(uniques: Unique[] = [], defaults: () => Doc = () => ({})) {
  const rows = new Map<string, Doc>()

  const all = () => [...rows.values()]
  const assertUnique = (candidate: Doc) => {
    for (const { field, when } of uniques) {
      if (when && !when(candidate)) continue
      const clash = all().find((row) => String(row._id) !== String(candidate._id) && (!when || when(row)) && String(row[field]) === String(candidate[field]))
      if (clash) throw duplicateError(field)
    }
  }

  /** Caminho com ponto ("empresas.ids"): lê e grava dentro de objetos aninhados. */
  const read = (row: Doc, path: string) => path.split('.').reduce<any>((current, key) => current?.[key], row)
  const write = (row: Doc, path: string, value: unknown) => {
    const keys = path.split('.')
    const last = keys.pop()!
    const parent = keys.reduce<any>((current, key) => (current[key] ??= {}), row)
    parent[last] = value
  }

  const applyUpdate = (row: Doc, update: Doc) => {
    for (const [key, value] of Object.entries(update.$set ?? {})) write(row, key, value)
    for (const [key, value] of Object.entries(update.$max ?? {})) if (read(row, key) == null || (value as number) > read(row, key)) write(row, key, value)
    for (const [key, value] of Object.entries(update.$addToSet ?? {})) {
      // `{ $each: [...] }` adiciona cada valor que ainda não está na lista.
      const values: unknown[] = value && typeof value === 'object' && '$each' in (value as Doc) ? (value as Doc).$each : [value]
      for (const item of values) if (!(read(row, key) ?? []).some((current: unknown) => sameValue(current, item))) write(row, key, [...(read(row, key) ?? []), clone(item)])
    }
    for (const [key, value] of Object.entries(update.$pull ?? {})) {
      if (isSubdocCondition(value)) {
        // Condição sobre subdocumento (`{ perfilId: x }` ou `{ perfilId: { $in: [...] } }`): tira os itens que a satisfazem.
        write(row, key, (read(row, key) ?? []).filter((item: unknown) => !matchesFilter(item as Doc, value as Doc)))
        continue
      }
      // `{ $in: [...] }` tira cada valor da lista.
      const removed = new Set((value && typeof value === 'object' && '$in' in (value as Doc) ? (value as Doc).$in : [value]).map(String))
      write(row, key, (read(row, key) ?? []).filter((item: unknown) => !removed.has(String(item))))
    }
  }

  /** Documento criado por um upsert: igualdades do filtro + `$setOnInsert` + os demais operadores. */
  const upsertBase = (filter: Doc, update: Doc): Doc => {
    const base: Doc = {}
    for (const [key, value] of Object.entries(filter)) if (!key.startsWith('$') && !(value && typeof value === 'object' && !(value instanceof Types.ObjectId) && Object.keys(value).some((k) => k.startsWith('$')))) base[key] = value
    for (const [key, value] of Object.entries(update.$setOnInsert ?? {})) write(base, key, value)
    return base
  }

  class FakeDoc {
    [key: string]: any
    constructor(data: Doc) {
      Object.assign(this, defaults(), clone(data))
      if (!this._id) this._id = new Types.ObjectId()
    }
    set(path: string, value: unknown) {
      this[path] = value
    }
    async save() {
      const row = this.toObject()
      assertUnique(row)
      rows.set(String(this._id), row)
    }
    async deleteOne() {
      rows.delete(String(this._id))
    }
    toObject() {
      const out: Doc = {}
      for (const [key, value] of Object.entries(this)) if (typeof value !== 'function') out[key] = clone(value)
      return out
    }
  }

  const query = (filter: Doc, first: boolean) => {
    let sort: Record<string, 1 | -1> = {}
    const run = () => {
      const found = sortDocs(all().filter((row) => matchesFilter(row, filter)), sort).map((row) => clone(row))
      return first ? (found[0] ?? null) : found
    }
    const chain = {
      sort: (value: Record<string, 1 | -1>) => ((sort = value), chain),
      select: () => chain,
      lean: async () => run(),
      then: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) => {
        const result = run()
        const value = first ? (result ? new FakeDoc(result as Doc) : null) : (result as Doc[]).map((row) => new FakeDoc(row))
        return Promise.resolve(value).then(resolve, reject)
      },
    }
    return chain
  }

  class Model extends FakeDoc {
    static find(filter: Doc = {}) {
      return query(filter, false)
    }
    static findOne(filter: Doc = {}) {
      return query(filter, true)
    }
    static findById(id: unknown) {
      return query({ _id: id }, true)
    }
    static async exists(filter: Doc) {
      const row = all().find((item) => matchesFilter(item, filter))
      return row ? { _id: row._id } : null
    }
    static async countDocuments(filter: Doc = {}) {
      return all().filter((row) => matchesFilter(row, filter)).length
    }
    static async create(data: Doc) {
      const doc = new Model(data)
      await doc.save()
      return doc
    }
    static async updateOne(filter: Doc, update: Doc, options: Doc = {}) {
      const row = all().find((item) => matchesFilter(item, filter))
      if (!row) {
        if (options.upsert) {
          const created = new Model(upsertBase(filter, update))
          applyUpdate(created as unknown as Doc, update)
          await created.save()
          return { upsertedCount: 1, modifiedCount: 0, matchedCount: 0 }
        }
        return { upsertedCount: 0, modifiedCount: 0, matchedCount: 0 }
      }
      applyUpdate(row, update)
      return { upsertedCount: 0, modifiedCount: 1, matchedCount: 1 }
    }
    /** Sem `returnDocument: 'after'` devolve o documento ANTERIOR (ou `null` ao inserir), como o Mongo. Encadeável com `.lean()`. */
    static findOneAndUpdate(filter: Doc, update: Doc, options: Doc = {}) {
      const run = async () => {
        const row = all().find((item) => matchesFilter(item, filter))
        if (!row) {
          if (options.upsert) await Model.updateOne(filter, update, options)
          return options.returnDocument === 'after' ? clone(all().find((item) => matchesFilter(item, filter)) ?? null) : null
        }
        const before = clone(row)
        applyUpdate(row, update)
        return options.returnDocument === 'after' ? clone(row) : before
      }
      return { lean: run, then: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) => run().then(resolve, reject) }
    }
    static async updateMany(filter: Doc, update: Doc) {
      const matched = all().filter((row) => matchesFilter(row, filter))
      matched.forEach((row) => applyUpdate(row, update))
      return { modifiedCount: matched.length }
    }
    static async bulkWrite(ops: Array<{ updateOne: { filter: Doc; update: Doc } }>) {
      for (const op of ops) await Model.updateOne(op.updateOne.filter, op.updateOne.update)
    }
    static async deleteMany(filter: Doc) {
      const matched = all().filter((item) => matchesFilter(item, filter))
      for (const row of matched) rows.delete(String(row._id))
      return { deletedCount: matched.length }
    }
    static async aggregate(pipeline: Doc[]) {
      let current = all()
      const totals = new Map<string, number>()
      for (const stage of pipeline) {
        if (stage.$match) current = current.filter((row) => matchesFilter(row, stage.$match))
        if (stage.$group) {
          const field = String(stage.$group._id).slice(1)
          for (const row of current) totals.set(String(row[field]), (totals.get(String(row[field])) ?? 0) + 1)
        }
      }
      return [...totals.entries()].map(([id, total]) => ({ _id: new Types.ObjectId(id), total }))
    }
  }

  return { Model, rows, reset: () => rows.clear(), seed: (data: Doc) => { const row = { ...data, _id: data._id ?? new Types.ObjectId() }; rows.set(String(row._id), clone(row)); return row } }
}
