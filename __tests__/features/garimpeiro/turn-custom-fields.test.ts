import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  generate: vi.fn(),
  buildTools: vi.fn(),
  fields: vi.fn(),
}))

vi.mock('@/lib/db/models/GarimpeiroReason', () => ({ GarimpeiroReason: { find: () => ({ sort: () => ({ limit: () => ({ select: () => ({ lean: async () => [] }) }) }) }) } }))
vi.mock('@/lib/ai/generate', () => ({ generateAi: mocks.generate }))
vi.mock('@/lib/web-search', () => ({ getSearchEngine: () => ({}) }))
vi.mock('@/features/engramind/server/memory-context', () => ({ getMemoryContext: async () => ({ block: '' }) }))
vi.mock('@/features/custom-fields/services/custom-field-service', () => ({ getActiveCustomFields: mocks.fields }))
vi.mock('@/features/garimpeiro/services/run-service', () => ({ bumpConsumption: async () => undefined }))
vi.mock('@/features/garimpeiro/services/settings-store', () => ({
  loadGarimpeiroSettings: async () => ({ criterios: [], pontuacaoMinima: 50 }),
  activeCriteria: () => [],
}))
vi.mock('@/features/garimpeiro/services/system-context', () => ({ garimpeiroCompanyContext: async () => ({ companyId: 'aaaaaaaaaaaaaaaaaaaaaaaa', company: { nome: 'Zaturno' } }) }))
vi.mock('@/features/garimpeiro/engine/tools', () => ({ buildGarimpeiroTools: mocks.buildTools }))

import { Types } from 'mongoose'
import { DEFAULT_GARIMPEIRO_FEATURE } from '@/features/ai/schemas'
import { executeGarimpeiroTurn } from '@/features/garimpeiro/engine/turn'

const categoria = {
  id: 'f1',
  entidade: 'clientes',
  chave: 'categoria',
  rotulo: 'Categoria',
  descricao: '',
  tipo: 'lista_multipla',
  opcoes: ['Agências e potenciais revendedores'],
  casasDecimais: null,
  preenchidoPor: 'usuarios',
  colunaFonte: null,
  permissao: null,
  obrigatorio: false,
  arquivado: false,
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.generate.mockResolvedValue({ ok: true })
  mocks.buildTools.mockReturnValue({})
})

describe('turno do Agente Garimpeiro com campos da ficha (ZC-54)', () => {
  it('lê os campos preenchíveis da empresa e os entrega ao prompt e às ferramentas', async () => {
    mocks.fields.mockResolvedValue([categoria, { ...categoria, chave: 'erp', rotulo: 'ERP', preenchidoPor: 'fonte' }])
    await executeGarimpeiroTurn({
      run: { _id: new Types.ObjectId(), companyId: new Types.ObjectId('aaaaaaaaaaaaaaaaaaaaaaaa') },
      feature: { ...DEFAULT_GARIMPEIRO_FEATURE, provider: 'openai' as never, model: 'gpt' },
      signal: new AbortController().signal,
    })
    expect(mocks.fields).toHaveBeenCalledWith('aaaaaaaaaaaaaaaaaaaaaaaa', 'clientes')
    const instructions = mocks.generate.mock.calls[0]![0].instructions as string
    expect(instructions).toContain('- Categoria (campo `categoria`')
    expect(instructions).not.toContain('`erp`')
    expect(mocks.buildTools.mock.calls[0]![0].camposFicha.map((def: { chave: string }) => def.chave)).toEqual(['categoria'])
  })
})
