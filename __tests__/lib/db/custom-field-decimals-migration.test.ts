import { beforeEach, describe, expect, it, vi } from 'vitest'

type Field = { _id: string; tipo: string; preenchidoPor: string; colunaFonte: string | null; casasDecimais?: string | null }

const mocks = vi.hoisted(() => ({ fields: [] as Field[] }))

const matches = (field: Field, filter: Record<string, unknown>) =>
  Object.entries(filter).every(([key, expected]) => {
    const value = field[key as keyof Field] ?? null
    if (expected && typeof expected === 'object' && '$in' in expected) return (expected.$in as unknown[]).includes(value)
    return value === expected
  })

vi.mock('@/lib/logger', () => ({ logger: { info: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/db/models/CustomField', () => ({
  CustomField: {
    updateMany: async (filter: Record<string, unknown>, { $set }: { $set: Partial<Field> }) => {
      const hits = mocks.fields.filter((field) => matches(field, filter))
      hits.forEach((field) => Object.assign(field, $set))
      return { modifiedCount: hits.length }
    },
  },
}))

import { backfillCustomFieldDecimals, INTEGER_SOURCE_COLUMNS } from '@/lib/db/migrations/custom-field-decimals'

beforeEach(() => {
  mocks.fields = [
    { _id: 'fonte', tipo: 'numero', preenchidoPor: 'fonte', colunaFonte: null },
    { _id: 'empresa', tipo: 'numero', preenchidoPor: 'usuarios', colunaFonte: null },
    { _id: 'escolhido', tipo: 'numero', preenchidoPor: 'usuarios', colunaFonte: null, casasDecimais: 'inteiro' },
    { _id: 'limite', tipo: 'moeda', preenchidoPor: 'fonte', colunaFonte: null },
  ]
})

describe('migração custom-field-decimals (GO-DEV-764)', () => {
  it('sem conector com colunas inteiras, os campos Número sem a opção ficam decimais; outros tipos intactos', async () => {
    expect(INTEGER_SOURCE_COLUMNS).toEqual([])
    expect(await backfillCustomFieldDecimals()).toEqual({ inteiros: 0, decimais: 2 })
    const byId = Object.fromEntries(mocks.fields.map((field) => [field._id, field.casasDecimais ?? null]))
    expect(byId).toEqual({ fonte: 'decimal', empresa: 'decimal', escolhido: 'inteiro', limite: null })
  })

  it('idempotente: a segunda execução não muda nada nem sobrescreve a escolha da empresa', async () => {
    await backfillCustomFieldDecimals()
    mocks.fields[1]!.casasDecimais = 'inteiro'
    expect(await backfillCustomFieldDecimals()).toEqual({ inteiros: 0, decimais: 0 })
    expect(mocks.fields[1]!.casasDecimais).toBe('inteiro')
  })
})
