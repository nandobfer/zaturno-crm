import { describe, expect, it } from 'vitest'
import { metaWebIndexPlan } from '@/lib/db/migrations/marketing-meta-web'
import { ensureIndexes } from '@/lib/db/migrations/marketing-origin'

/** Índices da Meta Ads (ZC-99): criados no boot, sem recriar os equivalentes. */

const keysOf = (name: string) => metaWebIndexPlan().find(({ model }) => (model as unknown as { modelName: string }).modelName === name)!.specs.map((spec) => JSON.stringify(spec))

describe('migração da Meta Ads', () => {
  it('cobre vínculos, sinais do site e a fila dos envios', () => {
    expect(keysOf('MarketingMetaWebConnection').join()).toContain('datasetId')
    expect(keysOf('MarketingWebConversionEvidence').join()).toContain('submissaoId')
    expect(keysOf('MarketingActivationAudit').join()).toMatch(/conexaoId.*revisao.*acao.*unique/)
    expect(keysOf('MarketingSubmission').join()).toContain('marketing.proximaEm')
  })

  it('repetir não cria de novo, mesmo com outro nome no banco', async () => {
    const created: string[] = []
    const plan = metaWebIndexPlan().map(({ model, specs }) => {
      const indexes: Array<Record<string, unknown>> = []
      const collection = {
        collectionName: (model as unknown as { modelName: string }).modelName,
        listIndexes: () => ({ toArray: async () => [...indexes] }),
        createIndex: async (key: object, options: object) => {
          created.push(JSON.stringify(key))
          indexes.push({ ...options, key, name: `antigo_${indexes.length}` })
        },
      }
      return { model: { collection, db: { db: {} } } as never, specs }
    })
    await ensureIndexes(plan)
    expect(created).toHaveLength(plan.reduce((total, { specs }) => total + specs.length, 0))
    created.length = 0
    await ensureIndexes(plan)
    expect(created).toEqual([])
  })
})
