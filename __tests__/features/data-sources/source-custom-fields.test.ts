import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ defs: vi.fn(), clients: vi.fn(), bulk: vi.fn(), fieldUpdate: vi.fn(), recordAudit: vi.fn(), publish: vi.fn() }))
const chain = (value: unknown) => {
  const query = { select: () => query, lean: () => Promise.resolve(value) }
  return query
}

vi.mock('@/features/custom-fields/services/custom-field-service', () => ({ getActiveCustomFields: mocks.defs }))
vi.mock('@/lib/db/models/Client', () => ({ Client: { find: (filter: unknown) => chain(mocks.clients(filter)), bulkWrite: mocks.bulk } }))
vi.mock('@/lib/db/models/CustomField', () => ({ CustomField: { updateOne: mocks.fieldUpdate } }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/pusher/channels', () => ({ publishCompanyEvent: mocks.publish }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), error: vi.fn() }) }))

import { sourceFieldValues } from '@/features/data-sources/engine/custom-fields'

const COMPANY = 'aaaaaaaaaaaaaaaaaaaaaaaa'
const def = (chave: string, extra: Record<string, unknown>) => ({ id: `${chave}0000000000000000000`.slice(0, 24), chave, rotulo: chave, tipo: 'texto', opcoes: [], obrigatorio: false, preenchidoPor: 'fonte', colunaFonte: chave, ...extra })
const CATEGORIA = def('categoria', { rotulo: 'Categoria', tipo: 'lista', opcoes: ['TRANSPORTADORA'] })
const VEICULOS = def('veiculos', { tipo: 'numero' })
const VENCIDOS = def('vencidos', { tipo: 'sim_nao' })
const POTENCIAL = def('potencial', { preenchidoPor: 'usuarios', colunaFonte: null })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.defs.mockResolvedValue([CATEGORIA, VEICULOS, VENCIDOS, POTENCIAL])
  mocks.clients.mockReturnValue([
    { _id: 'c1', externo: { codigo: '10' }, campos: { categoria: 'TRANSPORTADORA', veiculos: 12, vencidos: false } },
    { _id: 'c2', externo: { codigo: '11' }, campos: {} },
  ])
})

describe('campos personalizados vindos da fonte', () => {

  it('valor inválido ou campo das pessoas: o item é ignorado com o motivo', () => {
    const defs = [CATEGORIA, VEICULOS] as never
    expect(sourceFieldValues(defs, { veiculos: 'muitos' })).toEqual({ motivo: expect.stringMatching(/informe um número/) })
    expect(sourceFieldValues(defs, { potencial: 'Alto' })).toEqual({ motivo: 'campo potencial não é preenchido pela fonte' })
    expect(sourceFieldValues(defs, undefined)).toEqual({ values: {} })
  })

  it('GO-DEV-764: a API de entrada recusa número/moeda fora da regra', () => {
    const limite = def('limite', { rotulo: 'Limite de crédito', tipo: 'moeda' })
    const notas = def('notas', { rotulo: 'Notas em 12 meses', tipo: 'numero', casasDecimais: 'inteiro' })
    const defs = [limite, notas] as never
    expect(sourceFieldValues(defs, { limite: -10 })).toEqual({ motivo: 'Limite de crédito: informe um valor a partir de 0' })
    expect(sourceFieldValues(defs, { notas: 12.5 })).toEqual({ motivo: 'Notas em 12 meses: informe um número inteiro' })
  })

})
