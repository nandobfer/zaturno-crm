import { matchesFilter, sortDocs } from './mongo-filter'

/**
 * Coleção em memória com a API mínima dos models Mongoose usada pelos serviços (filtros pelo
 * avaliador de `mongo-filter.ts`; updates `$set`, `$inc` e `$setOnInsert` com caminhos com ponto).
 */

type Doc = Record<string, unknown>

function getPath(doc: Doc, path: string): unknown {
  return path.split('.').reduce<unknown>((value, key) => (value && typeof value === 'object' ? (value as Doc)[key] : undefined), doc)
}

function setPath(doc: Doc, path: string, value: unknown) {
  const keys = path.split('.')
  let target = doc
  for (const key of keys.slice(0, -1)) {
    if (!target[key] || typeof target[key] !== 'object') target[key] = {}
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

export function memoryCollection(initial: Doc[] = []) {
  const docs: Doc[] = initial.map(clone)
  return {
    docs,
    find: (filter: Doc = {}) => query(() => docs.filter((doc) => matchesFilter(doc, filter)).map(clone)),
    findOne: (filter: Doc = {}) => query(() => clone(docs.find((doc) => matchesFilter(doc, filter)) ?? null)),
    findById: (id: unknown) => query(() => clone(docs.find((doc) => String(doc._id) === String(id)) ?? null)),
    findOneAndUpdate: (filter: Doc, update: Doc, options: { sort?: Record<string, 1 | -1> } = {}) =>
      query(() => {
        const doc = (options.sort ? sortDocs(docs, options.sort) : docs).find((item) => matchesFilter(item, filter))
        if (!doc) return null
        applyUpdate(doc, update)
        return clone(doc)
      }),
    updateOne: async (filter: Doc, update: Doc) => {
      const doc = docs.find((item) => matchesFilter(item, filter))
      if (doc) applyUpdate(doc, update)
      return { modifiedCount: doc ? 1 : 0, matchedCount: doc ? 1 : 0 }
    },
    updateMany: async (filter: Doc, update: Doc) => {
      const found = docs.filter((item) => matchesFilter(item, filter))
      for (const doc of found) applyUpdate(doc, update)
      return { modifiedCount: found.length, matchedCount: found.length }
    },
    countDocuments: async (filter: Doc = {}) => docs.filter((doc) => matchesFilter(doc, filter)).length,
  }
}
