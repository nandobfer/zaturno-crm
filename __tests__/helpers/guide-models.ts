import { Types } from 'mongoose'
import { matchesFilter } from './mongo-filter'
import { applyUpdate, memoryCollection } from './mongo-memory'

/**
 * Models falsos dos guias (ZC-24) sobre a coleção em memória, com o que o serviço usa a mais: `create` com os
 * índices únicos (rota não arquivada, `fabrica`, `{ guideId, versao }`, `{ userId, guideId }`), `exists`, `$max`,
 * `$push` com `$each`/`$slice` e o posicional `$` de `alvosAusentes` casado por `$elemMatch`.
 */

type Doc = Record<string, unknown>

const normalizeIds = (input: Doc): Doc => Object.fromEntries(Object.entries(input).map(([key, value]) => [key, value instanceof Types.ObjectId ? value.toHexString() : value]))

const duplicate = () => Object.assign(new Error('E11000 duplicate key'), { code: 11000 })

function withExtras(collection: ReturnType<typeof memoryCollection>, unique: (doc: Doc, others: Doc[]) => boolean, defaults: () => Doc) {
  const { docs } = collection
  const findOneAndUpdate = collection.findOneAndUpdate
  return {
    ...collection,
    create: async (input: Doc) => {
      // Id em texto: a coleção em memória clona com `structuredClone`, que tira o protótipo do ObjectId.
      const doc: Doc = { _id: new Types.ObjectId().toHexString(), ...defaults(), ...structuredClone(normalizeIds(input)) }
      if (unique(doc, docs)) throw duplicate()
      docs.push(doc)
      return { ...doc, toObject: () => structuredClone(doc) }
    },
    exists: async (filter: Doc) => (docs.some((doc) => matchesFilter(doc, filter)) ? { _id: 'x' } : null),
    findOneAndUpdate: (filter: Doc, update: Doc, options: Doc = {}) => {
      // Desarquivar com a rota ocupada: o índice único parcial recusa.
      const target = docs.find((doc) => matchesFilter(doc, filter))
      const set = (update.$set as Doc | undefined) ?? {}
      if (target && set.arquivado === false && docs.some((doc) => doc !== target && doc.rota === target.rota && doc.arquivado === false)) {
        return { select: () => ({}), lean: async () => Promise.reject(duplicate()) }
      }
      return findOneAndUpdate(filter, update, options)
    },
  }
}

export function fakeGuideModels() {
  const guides = withExtras(
    memoryCollection(),
    (doc, others) => others.some((other) => (other.arquivado === false && doc.arquivado === false && other.rota === doc.rota) || (doc.fabrica !== undefined && other.fabrica === doc.fabrica)),
    () => ({ ativo: false, arquivado: false, versaoAtiva: null, ultimaVersao: 0, rascunho: null, rascunhoPor: null, rascunhoEm: null, rev: 0, alvosAusentes: [], createdAt: new Date(), updatedAt: new Date() }),
  )
  const baseUpdate = guides.updateOne
  const Guide = {
    ...guides,
    updateOne: async (filter: Doc, update: Doc, options: { upsert?: boolean } = {}) => {
      const match = (filter.alvosAusentes as { $elemMatch?: Doc } | undefined)?.$elemMatch
      if (match) {
        const doc = guides.docs.find((item) => String(item._id) === String(filter._id))
        const entry = (doc?.alvosAusentes as Doc[] | undefined)?.find((item) => matchesFilter(item, match))
        if (!entry) return { matchedCount: 0, modifiedCount: 0 }
        entry.ultimaVez = (update.$set as Doc)['alvosAusentes.$.ultimaVez']
        entry.vezes = (entry.vezes as number) + ((update.$inc as Doc)['alvosAusentes.$.vezes'] as number)
        return { matchedCount: 1, modifiedCount: 1 }
      }
      const push = update.$push as Record<string, { $each: Doc[]; $slice: number }> | undefined
      if (push) {
        // `alvosAusentes: { $not: { $elemMatch } }`: só empurra se nenhuma entrada casa (push condicional atômico).
        const absent = (filter.alvosAusentes as { $not?: { $elemMatch: Doc } } | undefined)?.$not?.$elemMatch
        const { alvosAusentes: _ignored, ...rest } = filter
        void _ignored
        const doc = guides.docs.find((item) => matchesFilter(item, absent ? rest : filter) && (!absent || !((item.alvosAusentes as Doc[] | undefined) ?? []).some((entry) => matchesFilter(entry, absent))))
        if (!doc) return { matchedCount: 0, modifiedCount: 0 }
        for (const [field, value] of Object.entries(push)) doc[field] = [...((doc[field] as Doc[]) ?? []), ...value.$each].slice(value.$slice)
        return { matchedCount: 1, modifiedCount: 1 }
      }
      return baseUpdate(filter, update, options)
    },
  }
  const GuideVersion = withExtras(memoryCollection(), (doc, others) => others.some((other) => String(other.guideId) === String(doc.guideId) && other.versao === doc.versao), () => ({ notas: '', reexibir: false }))
  const views = memoryCollection()
  const GuideView = {
    ...views,
    updateOne: async (filter: Doc, update: Doc, options: { upsert?: boolean } = {}) => {
      const doc = views.docs.find((item) => matchesFilter(item, filter))
      const max = (update.$max as Doc | undefined) ?? {}
      if (doc) {
        for (const [key, value] of Object.entries(max)) doc[key] = Math.max((doc[key] as number) ?? 0, value as number)
        applyUpdate(doc, { $set: update.$set })
        return { matchedCount: 1, modifiedCount: 1 }
      }
      if (!options.upsert) return { matchedCount: 0, modifiedCount: 0 }
      const created: Doc = { ...filter, ...max }
      applyUpdate(created, { $set: update.$set, $setOnInsert: update.$setOnInsert }, true)
      views.docs.push(created)
      return { matchedCount: 0, modifiedCount: 0, upsertedCount: 1 }
    },
  }
  return { Guide, GuideVersion, GuideView }
}
