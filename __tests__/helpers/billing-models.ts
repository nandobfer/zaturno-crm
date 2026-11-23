import { vi } from 'vitest'
import { memoryCollection } from './mongo-memory'
import { matchesFilter } from './mongo-filter'

type Doc = Record<string, unknown>

let seq = 0
/** Id no formato de ObjectId (24 hex), guardado como string (o filtro compara ObjectId pelo valor). */
export const newId = () => (++seq).toString(16).padStart(24, '0')

/**
 * Coleção em memória com `create` (índices únicos simulados, erro 11000 como o Mongo) e `deleteOne`, para os
 * modelos da cobrança (ZC-23).
 */
export function billingCollection(unique: string[][] = [], initial: Doc[] = []) {
  const base = memoryCollection(initial)
  const create = vi.fn(async (input: Doc) => {
    // ObjectId vira string (o `structuredClone` da coleção em memória perderia o valor; o filtro compara pelo valor).
    const plain = Object.fromEntries(Object.entries(input).map(([key, value]) => [key, value && typeof value === 'object' && '_bsontype' in value ? String(value) : value]))
    const doc: Doc = { _id: newId(), createdAt: new Date(), updatedAt: new Date(), ...plain }
    for (const keys of unique) {
      if (base.docs.some((item) => keys.every((key) => String(item[key]) === String(doc[key])))) throw Object.assign(new Error('E11000 duplicate key'), { code: 11000 })
    }
    base.docs.push(doc)
    return { ...structuredClone(doc), toObject: () => structuredClone(doc) }
  })
  return {
    ...base,
    create,
    deleteOne: async (filter: Doc) => {
      const index = base.docs.findIndex((doc) => matchesFilter(doc, filter))
      if (index >= 0) base.docs.splice(index, 1)
      return { deletedCount: index >= 0 ? 1 : 0 }
    },
  }
}

export type BillingCollection = ReturnType<typeof billingCollection>
