import { Types } from 'mongoose'
import { findChain, matchesFilter } from './mongo-filter'

type Doc = Record<string, unknown> & { _id: Types.ObjectId }

/**
 * Modelo Mongoose em memória para Tarefas e Compromissos (issue #89): `new` + `save`, `find`,
 * `findOne`, `countDocuments` e `findOneAndUpdate` com `$set`/`$push`, filtrando com o avaliador de
 * filtros dos testes.
 */
export function memoryModel(rows: () => Doc[]) {
  return class MemoryModel {
    [key: string]: unknown
    constructor(data: Record<string, unknown>) {
      Object.assign(this, { _id: new Types.ObjectId(), createdAt: new Date(), ...data })
    }
    set() {}
    async save() {
      rows().push(this as unknown as Doc)
    }
    toObject() {
      return { ...this }
    }
    static find(filter: Record<string, unknown>) {
      return findChain(() => rows(), filter)
    }
    static findOne(filter: Record<string, unknown>) {
      return { lean: async () => rows().find((row) => matchesFilter(row, filter)) ?? null }
    }
    static async countDocuments(filter: Record<string, unknown>) {
      return rows().filter((row) => matchesFilter(row, filter)).length
    }
    static findOneAndUpdate(filter: Record<string, unknown>, update: { $set?: Record<string, unknown>; $push?: Record<string, unknown> }) {
      return {
        lean: async () => {
          const row = rows().find((item) => matchesFilter(item, filter))
          if (!row) return null
          Object.assign(row, update.$set ?? {})
          for (const [key, value] of Object.entries(update.$push ?? {})) row[key] = [...((row[key] as unknown[]) ?? []), value]
          return { ...row }
        },
      }
    }
  }
}
