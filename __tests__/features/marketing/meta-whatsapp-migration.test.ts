import { beforeEach, describe, expect, it } from 'vitest'
import { MarketingMetaDeparture } from '@/lib/db/models/MarketingMetaDeparture'
import { metaWhatsAppIndexPlan } from '@/lib/db/migrations/marketing-meta-whatsapp'
import { ensureIndexes } from '@/lib/db/migrations/marketing-origin'

/** Expiração dos registros de saída (ZC-100): a migração instala o TTL declarado no modelo. */

type Index = { name: string; key: object; unique?: boolean; expireAfterSeconds?: number }
const state = { indexes: [] as Index[], calls: [] as string[], commandError: null as Error | null }
const plan = metaWhatsAppIndexPlan().filter(({ model }) => (model as unknown) === MarketingMetaDeparture)
const fake = {
  db: {
    db: {
      command: async ({ collMod, index }: { collMod: string; index: { name: string; expireAfterSeconds: number } }) => {
        state.calls.push(`ajusta ${collMod}.${index.name}`)
        if (state.commandError) throw state.commandError
        state.indexes = state.indexes.map((item) => (item.name === index.name ? { ...item, expireAfterSeconds: index.expireAfterSeconds } : item))
      },
    },
  },
  collection: {
    collectionName: 'saidas',
    listIndexes: () => ({ toArray: async () => [...state.indexes] }),
    createIndex: async (key: object, options: object) => {
      const name = Object.keys(key).join('_')
      state.calls.push(`cria ${name}`)
      state.indexes.push({ name, key, ...options })
    },
  },
}
const run = () => ensureIndexes(plan.map(({ specs }) => ({ model: fake as never, specs })))
const expiry = () => state.indexes.filter((index) => JSON.stringify(index.key) === '{"ate":1}').map((index) => index.expireAfterSeconds)

beforeEach(() => {
  state.indexes = []
  state.calls = []
  state.commandError = null
})

describe('migração dos índices de saída', () => {
  it('cria com a expiração do modelo e repete sem mexer', async () => {
    expect(plan).toHaveLength(1)
    await run()
    expect(expiry()).toEqual([60])
    state.calls = []
    await run()
    expect(state.calls).toEqual([])
  })

  it.each<{ caso: string; expireAfterSeconds?: number }>([{ caso: 'sem expiração' }, { caso: 'com outro prazo', expireAfterSeconds: 3600 }])('ajusta no lugar só o índice $caso', async ({ expireAfterSeconds }) => {
    state.indexes = [{ name: 'unico', key: { companyId: 1, token: 1 }, unique: true }, { name: 'antigo', key: { ate: 1 }, expireAfterSeconds }]
    await run()
    expect(state.calls).toEqual(['ajusta saidas.antigo'])
    expect(expiry()).toEqual([60])
  })

  it('dois processos com a mesma leitura do índice legado: nenhum remove nem recria, e a expiração fica', async () => {
    state.indexes = [{ name: 'companyId_1_token_1', key: { companyId: 1, token: 1 }, unique: true }, { name: 'ate_1', key: { ate: 1 } }]
    await Promise.all([run(), run()])
    expect(state.calls).toEqual(['ajusta saidas.ate_1', 'ajusta saidas.ate_1'])
    expect(expiry()).toEqual([60])
  })

  it('falha no ajuste interrompe a migração e preserva o índice', async () => {
    state.indexes = [{ name: 'ate_1', key: { ate: 1 } }]
    state.commandError = new Error('sem permissão')
    await expect(run()).rejects.toThrow('sem permissão')
    expect(expiry()).toEqual([undefined])
  })
})
