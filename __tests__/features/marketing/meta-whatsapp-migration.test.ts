import { beforeEach, describe, expect, it } from 'vitest'
import { MarketingMetaDeparture } from '@/lib/db/models/MarketingMetaDeparture'
import { metaWhatsAppIndexPlan } from '@/lib/db/migrations/marketing-meta-whatsapp'
import { ensureIndexes } from '@/lib/db/migrations/marketing-origin'

/** Expiração dos registros de saída (ZC-100): a migração instala o TTL declarado no modelo. */

type Index = { name: string; key: object; unique?: boolean; expireAfterSeconds?: number }
const state = { indexes: [] as Index[], calls: [] as string[], dropError: null as object | null }
const plan = metaWhatsAppIndexPlan().filter(({ model }) => (model as unknown) === MarketingMetaDeparture)
const fake = {
  collection: {
    listIndexes: () => ({ toArray: async () => [...state.indexes] }),
    dropIndex: async (name: string) => {
      state.calls.push(`remove ${name}`)
      state.indexes = state.indexes.filter((index) => index.name !== name)
      if (state.dropError) throw state.dropError
    },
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
  state.dropError = null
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

  it.each<{ caso: string; expireAfterSeconds?: number }>([{ caso: 'sem expiração' }, { caso: 'com outro prazo', expireAfterSeconds: 3600 }])('refaz só o índice $caso', async ({ expireAfterSeconds }) => {
    state.indexes = [{ name: 'unico', key: { companyId: 1, token: 1 }, unique: true }, { name: 'antigo', key: { ate: 1 }, expireAfterSeconds }]
    await run()
    expect(state.calls).toEqual(['remove antigo', 'cria ate'])
    expect(expiry()).toEqual([60])
  })

  it('índice já removido por outro processo não interrompe; outra falha, sim', async () => {
    state.indexes = [{ name: 'antigo', key: { ate: 1 } }]
    state.dropError = { code: 27 }
    await run()
    expect(expiry()).toEqual([60])
    state.indexes = [{ name: 'antigo', key: { ate: 1 } }]
    state.dropError = Object.assign(new Error('sem permissão'), { code: 13 })
    await expect(run()).rejects.toThrow('sem permissão')
  })
})
