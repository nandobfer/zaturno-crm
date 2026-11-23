/**
 * Coleção Mongo FALSA em memória para testes de serviço (sem banco): só o que os serviços de perfis da empresa usam
 * (`find`/`findOne`/`findOneAndUpdate`/`insertMany`/`updateOne`/`updateMany`/`deleteMany`/`exists`/`bulkWrite`,
 * documentos com `save`/`deleteOne`/`validate`). Filtros: igualdade (com `null` = ausente), `$in`, `$ne`, `$type`,
 * `$lt` e `$or`.
 */

type Row = Record<string, unknown> & { _id: string }

let counter = 0
export const newId = () => (++counter).toString(16).padStart(24, '0')

const norm = (value: unknown): unknown => {
  if (value === undefined) return null
  if (value && typeof value === 'object' && !Array.isArray(value) && !(value instanceof Date) && typeof (value as { toHexString?: unknown }).toHexString === 'function') return String(value)
  return value
}

function equals(actual: unknown, expected: unknown): boolean {
  const a = norm(actual)
  const e = norm(expected)
  if (Array.isArray(a)) return e === null ? a.length === 0 : a.map(norm).some((item) => item === e)
  if (a instanceof Date || e instanceof Date) return String(a) === String(e)
  return a === e
}

function matchesValue(actual: unknown, cond: unknown): boolean {
  if (cond && typeof cond === 'object' && !Array.isArray(cond) && !(cond instanceof Date) && typeof (cond as { toHexString?: unknown }).toHexString !== 'function') {
    const ops = cond as Record<string, unknown>
    return Object.entries(ops).every(([op, value]) => {
      if (op === '$in') return (value as unknown[]).some((item) => equals(actual, item))
      if (op === '$ne') return !equals(actual, value)
      if (op === '$type') return norm(actual) !== null
      if (op === '$lt') return actual !== null && actual !== undefined && (actual as number | Date) < (value as number | Date)
      throw new Error(`operador não suportado no fake: ${op}`)
    })
  }
  return equals(actual, cond)
}

export const matches = (row: Row, filter: Record<string, unknown> = {}): boolean =>
  Object.entries(filter).every(([key, cond]) => (key === '$or' ? (cond as Array<Record<string, unknown>>).some((sub) => matches(row, sub)) : matchesValue(row[key], cond)))

const clone = <T>(value: T): T => structuredClone(value)

function applyUpdate(row: Row, update: Record<string, unknown>) {
  for (const [op, fields] of Object.entries(update)) {
    if (op === '_auditContext') continue
    if (!op.startsWith('$')) {
      row[op] = fields
      continue
    }
    for (const [key, value] of Object.entries(fields as Record<string, unknown>)) {
      if (op === '$set') row[key] = norm(value) === value ? value : String(value)
      else if (op === '$addToSet') {
        const list = ((row[key] as unknown[]) ?? []).map(norm)
        const each = value && typeof value === 'object' && '$each' in (value as object) ? ((value as { $each: unknown[] }).$each) : [value]
        for (const item of each) if (!list.includes(norm(item))) list.push(norm(item))
        row[key] = list
      } else throw new Error(`atualização não suportada no fake: ${op}`)
    }
  }
}

export interface FakeCollectionOptions {
  /** Normalização do documento ao salvar (o `pre("validate")` do modelo real). */
  normalize?: (row: Row) => void
  /** Campos únicos (como os índices): `[["companyId","slug"]]`. */
  unique?: string[][]
}

export function createFakeCollection(options: FakeCollectionOptions = {}) {
  const rows: Row[] = []

  const assertUnique = (row: Row) => {
    for (const fields of options.unique ?? []) {
      const clash = rows.find((other) => other._id !== row._id && fields.every((field) => norm(other[field]) === norm(row[field])))
      if (clash) throw Object.assign(new Error('E11000 duplicate key'), { code: 11000 })
    }
  }

  const plain = (data: Record<string, unknown>) => Object.fromEntries(Object.entries(data).map(([key, value]) => [key, Array.isArray(value) ? value.map(norm) : norm(value)]))
  const toStored = (data: Record<string, unknown>): Row => {
    const row: Row = { ...plain(data), _id: data._id ? String(data._id) : newId() }
    options.normalize?.(row)
    return row
  }

  function doc(row: Row) {
    const target: Record<string, unknown> = clone(row)
    const api = {
      set(path: string, value: unknown) {
        if (path !== '_auditContext') target[path] = value
      },
      async validate() {
        const copy = toStored({ ...target })
        Object.assign(target, copy)
      },
      async save() {
        const stored = toStored({ ...target, _id: row._id })
        assertUnique(stored)
        const index = rows.findIndex((item) => item._id === row._id)
        if (index >= 0) rows[index] = stored
        else rows.push(stored)
        Object.assign(target, clone(stored))
        return proxy
      },
      async deleteOne() {
        const index = rows.findIndex((item) => item._id === row._id)
        if (index >= 0) rows.splice(index, 1)
      },
      toObject() {
        return clone({ ...target }) as Row
      },
    }
    const proxy: Record<string, unknown> = new Proxy(target, {
      get: (obj, key) => (key in api ? api[key as keyof typeof api] : obj[key as string]),
      set: (obj, key, value) => {
        obj[key as string] = value
        return true
      },
    })
    return proxy
  }

  const query = <T>(resolve: () => T, plain: () => unknown) => {
    const q = {
      select: () => q,
      sort: () => q,
      lean: async () => plain(),
      then: (ok: (value: T) => unknown, fail?: (error: unknown) => unknown) => Promise.resolve().then(resolve).then(ok, fail),
    }
    return q
  }

  const model = Object.assign(
    function FakeModel(data: Record<string, unknown>) {
      return doc({ ...plain(data), _id: data._id ? String(data._id) : newId() } as Row)
    },
    {
      rows,
      reset: () => rows.splice(0, rows.length),
      seed: (...items: Array<Record<string, unknown>>) => items.map((item) => {
        const stored = toStored(item)
        rows.push(stored)
        return stored
      }),
      find: (filter: Record<string, unknown> = {}) => {
        const found = () => rows.filter((row) => matches(row, filter))
        return query(() => found().map(doc), () => clone(found()))
      },
      findOne: (filter: Record<string, unknown> = {}) => {
        const found = () => rows.find((row) => matches(row, filter)) ?? null
        return query(() => (found() ? doc(found()!) : null), () => (found() ? clone(found()) : null))
      },
      findById: (id: string) => model.findOne({ _id: id }),
      findOneAndUpdate: (filter: Record<string, unknown>, update: Record<string, unknown>, opts: { returnDocument?: 'before' | 'after' } = {}) => {
        const run = () => {
          const row = rows.find((item) => matches(item, filter))
          if (!row) return null
          const before = clone(row)
          applyUpdate(row, update)
          return opts.returnDocument === 'after' ? clone(row) : before
        }
        let result: unknown
        let done = false
        const once = () => {
          if (!done) {
            result = run()
            done = true
          }
          return result
        }
        return query(once, once)
      },
      insertMany: async (items: Array<Record<string, unknown>>) => {
        const stored = items.map(toStored)
        for (const row of stored) {
          assertUnique(row)
          rows.push(row)
        }
        return stored.map((row) => clone(row))
      },
      updateOne: async (filter: Record<string, unknown>, update: Record<string, unknown>) => {
        const row = rows.find((item) => matches(item, filter))
        if (row) applyUpdate(row, update)
        return { modifiedCount: row ? 1 : 0 }
      },
      updateMany: async (filter: Record<string, unknown>, update: Record<string, unknown>) => {
        const found = rows.filter((item) => matches(item, filter))
        for (const row of found) applyUpdate(row, update)
        return { modifiedCount: found.length }
      },
      deleteMany: async (filter: Record<string, unknown>) => {
        const keep = rows.filter((row) => !matches(row, filter))
        const removed = rows.length - keep.length
        rows.splice(0, rows.length, ...keep)
        return { deletedCount: removed }
      },
      exists: async (filter: Record<string, unknown>) => (rows.some((row) => matches(row, filter)) ? { _id: 'x' } : null),
      bulkWrite: async (ops: Array<{ updateOne: { filter: Record<string, unknown>; update: Record<string, unknown> } }>) => {
        for (const op of ops) await model.updateOne(op.updateOne.filter, op.updateOne.update)
        return {}
      },
    },
  )
  return model
}

export type FakeCollection = ReturnType<typeof createFakeCollection>
