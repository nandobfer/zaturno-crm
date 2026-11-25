import { matchesFilter, sortDocs } from './mongo-filter'

/**
 * Coleção em memória com a API mínima dos models Mongoose usada pelos serviços (filtros pelo
 * avaliador de `mongo-filter.ts`; updates `$set`, `$inc` e `$setOnInsert` com caminhos com ponto).
 * Como no Mongo, `$set` em `a.b` com `a: null` lança (código 28).
 */

type Doc = Record<string, unknown>

function getPath(doc: Doc, path: string): unknown {
  return path.split('.').reduce<unknown>((value, key) => (value && typeof value === 'object' ? (value as Doc)[key] : undefined), doc)
}

function setPath(doc: Doc, path: string, value: unknown) {
  const keys = path.split('.')
  let target = doc
  for (const key of keys.slice(0, -1)) {
    // Como o Mongo (erro 28): campo ausente é criado; `null` ou valor escalar no caminho recusa o `$set`.
    if (target[key] === undefined) target[key] = {}
    else if (target[key] === null || typeof target[key] !== 'object') throw Object.assign(new Error(`Cannot create field '${keys[keys.length - 1]}' in element {${key}: ${JSON.stringify(target[key])}}`), { code: 28 })
    target = target[key] as Doc
  }
  target[keys[keys.length - 1]!] = value
}

export function applyUpdate(doc: Doc, update: Doc, inserting = false) {
  for (const [path, value] of Object.entries((update.$set as Doc) ?? {})) setPath(doc, path, value)
  for (const [path, value] of Object.entries((update.$inc as Doc) ?? {})) setPath(doc, path, ((getPath(doc, path) as number | undefined) ?? 0) + (value as number))
  if (inserting) for (const [path, value] of Object.entries((update.$setOnInsert as Doc) ?? {})) setPath(doc, path, value)
}

const clone = <T>(value: T): T => (value === null || value === undefined ? value : structuredClone(value))

const query = <T>(value: () => T) => {
  const q = { select: () => q, sort: () => q, limit: () => q, lean: async () => value() }
  return q
}

/** Documento novo de um upsert: os campos de igualdade do filtro + `$set` + `$setOnInsert`. */
function upserted(filter: Doc, update: Doc): Doc {
  const doc: Doc = {}
  for (const [key, value] of Object.entries(filter)) if (!key.startsWith('$') && (value === null || typeof value !== 'object' || value instanceof Date || '_bsontype' in value)) setPath(doc, key, value)
  applyUpdate(doc, update, true)
  return doc
}

export function memoryCollection(initial: Doc[] = []) {
  const docs: Doc[] = initial.map(clone)
  const updateOne = async (filter: Doc, update: Doc, options: { upsert?: boolean } = {}) => {
    const doc = docs.find((item) => matchesFilter(item, filter))
    if (doc) applyUpdate(doc, update)
    else if (options.upsert) docs.push(upserted(filter, update))
    return { modifiedCount: doc ? 1 : 0, matchedCount: doc ? 1 : 0, upsertedCount: !doc && options.upsert ? 1 : 0 }
  }
  return {
    docs,
    find: (filter: Doc = {}) => query(() => docs.filter((doc) => matchesFilter(doc, filter)).map(clone)),
    findOne: (filter: Doc = {}) => query(() => clone(docs.find((doc) => matchesFilter(doc, filter)) ?? null)),
    findById: (id: unknown) => query(() => clone(docs.find((doc) => String(doc._id) === String(id)) ?? null)),
    findOneAndUpdate: (filter: Doc, update: Doc, options: { sort?: Record<string, 1 | -1>; upsert?: boolean } = {}) =>
      query(() => {
        const doc = (options.sort ? sortDocs(docs, options.sort) : docs).find((item) => matchesFilter(item, filter))
        if (!doc) {
          if (!options.upsert) return null
          const created = upserted(filter, update)
          docs.push(created)
          return clone(created)
        }
        applyUpdate(doc, update)
        return clone(doc)
      }),
    updateOne,
    bulkWrite: async (ops: Array<{ updateOne: { filter: Doc; update: Doc; upsert?: boolean } }>) => {
      for (const op of ops) await updateOne(op.updateOne.filter, op.updateOne.update, { upsert: op.updateOne.upsert })
      return { ok: 1 }
    },
    updateMany: async (filter: Doc, update: Doc) => {
      const found = docs.filter((item) => matchesFilter(item, filter))
      for (const doc of found) applyUpdate(doc, update)
      return { modifiedCount: found.length, matchedCount: found.length }
    },
    countDocuments: async (filter: Doc = {}) => docs.filter((doc) => matchesFilter(doc, filter)).length,
    deleteMany: async (filter: Doc = {}) => {
      let deletedCount = 0
      for (let index = docs.length - 1; index >= 0; index--) {
        if (!matchesFilter(docs[index]!, filter)) continue
        docs.splice(index, 1)
        deletedCount++
      }
      return { deletedCount }
    },
  }
}
