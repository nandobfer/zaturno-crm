import { describe, expect, it } from 'vitest'
import { Lead, ACTIVE_LEAD_PER_CLIENT_INDEX, ACTIVE_LEAD_PER_CONTACT_INDEX } from '@/lib/db/models/Lead'

/**
 * Situação aberta gravada no próprio lead (ZC-29): as etapas são colunas de cada empresa, então o
 * índice único "um lead aberto por cliente/contato" não pode listar chaves e usa `emAndamento`,
 * derivado de `etapa` pelos ganchos do modelo (inclusive nos updates em massa).
 */

type Hook = { fn: (this: unknown, ...args: unknown[]) => void }

/** Ganchos `pre` do schema, por operação (API interna do Mongoose; se mudar, o teste falha alto). */
function preHooks(name: string): Hook[] {
  const hooks = (Lead.schema as unknown as { s: { hooks: { _pres: Map<string, Hook[]> } } }).s.hooks
  const list = hooks._pres.get(name)
  expect(list, `o modelo do Lead precisa de um gancho pre("${name}")`).toBeTruthy()
  return list!
}

/** Roda os ganchos do modelo: os internos do Mongoose exigem um documento/consulta real e falham num objeto simples. */
function runHooks(name: string, target: object, ...args: unknown[]): void {
  for (const hook of preHooks(name)) {
    try {
      hook.fn.call(target, ...args)
    } catch {
      // gancho interno do Mongoose (documento/consulta de verdade): não é o nosso
    }
  }
}

describe('modelo do Lead para o funil configurável', () => {
  it('o schema mantém emAndamento e deixa de fixar as etapas num enum', () => {
    expect(Lead.schema.path('emAndamento')).toBeTruthy()
    const etapa = Lead.schema.path('etapa') as unknown as { options?: { enum?: unknown } }
    expect(etapa.options?.enum).toBeUndefined()
  })

  it('os índices únicos de lead ativo filtram por emAndamento (e não por etapa)', () => {
    const indexes = Lead.schema.indexes() as Array<[Record<string, unknown>, Record<string, unknown>]>
    const byName = new Map(indexes.map(([fields, options]) => [String(options?.name), { fields, options }]))
    for (const name of [ACTIVE_LEAD_PER_CLIENT_INDEX, ACTIVE_LEAD_PER_CONTACT_INDEX]) {
      const index = byName.get(name)
      expect(index, `índice ${name} ausente`).toBeTruthy()
      expect(index!.options.partialFilterExpression).toMatchObject({ emAndamento: true })
      expect(JSON.stringify(index!.options.partialFilterExpression)).not.toContain('etapa')
    }
  })

  it('salvar grava emAndamento a partir da etapa (aberto em andamento; fechado nos desfechos)', () => {
    for (const etapa of ['prospeccao', 'lead', 'venda_quente', 'col-nova']) {
      const doc: Record<string, unknown> = { etapa, emAndamento: false, isNew: true, isModified: () => true }
      runHooks('save', doc)
      expect(doc.emAndamento).toBe(true)
    }
    for (const etapa of ['convertido', 'perdido', 'opt_out']) {
      const doc: Record<string, unknown> = { etapa, emAndamento: true, isNew: true, isModified: () => true }
      runHooks('save', doc)
      expect(doc.emAndamento).toBe(false)
    }
  })

  it('updateOne/updateMany/findOneAndUpdate com etapa preenchem emAndamento no update', () => {
    for (const operation of ['updateOne', 'updateMany', 'findOneAndUpdate']) {
      const update: Record<string, unknown> = { $set: { etapa: 'perdido' } }
      const query: Record<string, unknown> = { getUpdate: () => update, set: (patch: Record<string, unknown>) => Object.assign(query, patch) }
      runHooks(operation, query)
      expect(query.emAndamento, operation).toBe(false)
    }
  })

  it('insertMany também deriva emAndamento de cada documento', () => {
    const docs = [{ etapa: 'lead' }, { etapa: 'convertido' }]
    runHooks('insertMany', {}, () => {}, docs)
    expect(docs).toEqual([{ etapa: 'lead', emAndamento: true }, { etapa: 'convertido', emAndamento: false }])
  })
})
