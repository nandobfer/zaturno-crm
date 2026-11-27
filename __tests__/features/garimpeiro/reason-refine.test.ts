import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  findOne: vi.fn(),
  find: vi.fn(),
  reasonUpdate: vi.fn(),
  leadUpdateMany: vi.fn(),
  clientUpdateMany: vi.fn(),
  prospectUpdateMany: vi.fn(),
  generate: vi.fn(),
  summary: { enabled: true, provider: 'openai', model: 'gpt', variant: null, temperature: null, maxOutputTokens: null, fallbacks: [] },
}))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/GarimpeiroReason', () => ({
  GarimpeiroReason: {
    findOne: () => ({ lean: async () => mocks.findOne() }),
    find: () => ({ sort: () => ({ limit: () => ({ lean: async () => mocks.find() }) }) }),
    updateOne: mocks.reasonUpdate,
  },
}))
vi.mock('@/lib/db/models/Lead', () => ({ Lead: { updateMany: mocks.leadUpdateMany } }))
vi.mock('@/lib/db/models/Client', () => ({ Client: { updateMany: mocks.clientUpdateMany } }))
vi.mock('@/lib/db/models/GarimpeiroProspect', () => ({ GarimpeiroProspect: { updateMany: mocks.prospectUpdateMany } }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: vi.fn() }))
vi.mock('@/lib/ai/generate', () => ({ generateAi: mocks.generate }))
vi.mock('@/features/ai/server/settings', () => ({ loadAiFeature: async () => ({ settings: mocks.summary }) }))
vi.mock('@/features/garimpeiro/services/events', () => ({ publishGarimpeiroEvent: vi.fn() }))
vi.mock('@/features/garimpeiro/services/settings-service', () => ({ assertCanView: vi.fn(), assertCanConfigure: vi.fn() }))
vi.mock('@/features/users/services/user-display-names', () => ({ userDisplayNames: async () => new Map() }))

import { parseRefinement, refineReason } from '@/features/garimpeiro/services/reason-service'

const COMPANY = 'aaaaaaaaaaaaaaaaaaaaaaaa'
const DRAFT = { _id: 'd0d0d0d0d0d0d0d0d0d0d0d0', texto: 'franquia nao serve', origem: 'pessoa', barradas: 1 }
const EXISTING = { _id: 'e0e0e0e0e0e0e0e0e0e0e0e0', texto: 'Redes de franquias (compra centralizada)', barradas: 4 }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.findOne.mockResolvedValue(DRAFT)
  mocks.find.mockResolvedValue([EXISTING])
  mocks.reasonUpdate.mockResolvedValue({ modifiedCount: 1 })
})

describe('redação e deduplicação dos motivos', () => {
  it('lê o JSON do modelo e ignora id que não é de um motivo existente', () => {
    expect(parseRefinement('```json\n{"texto":"Redes de franquias","igualA":"e0"}\n```', new Set(['e0']))).toEqual({ texto: 'Redes de franquias', igualA: 'e0' })
    expect(parseRefinement('{"texto":"Redes de franquias","igualA":"inventado"}', new Set(['e0']))?.igualA).toBeNull()
    expect(parseRefinement('não é json', new Set())).toBeNull()
  })

  it('duplicado: os vínculos passam para o motivo existente e o rascunho sai da lista', async () => {
    mocks.generate.mockResolvedValue({ ok: true, text: JSON.stringify({ texto: 'x x x', igualA: EXISTING._id }) })
    expect(await refineReason(COMPANY, DRAFT._id)).toBe('merged')
    expect(mocks.leadUpdateMany).toHaveBeenCalledWith(expect.anything(), { $set: { 'garimpagem.desqualificacao.motivoId': EXISTING._id, 'garimpagem.desqualificacao.texto': EXISTING.texto } })
    expect(mocks.clientUpdateMany).toHaveBeenCalled()
    // ZC-66: as candidatas descartadas pelo rascunho passam para o motivo existente (exemplos e textos seguem a mescla).
    expect(mocks.prospectUpdateMany).toHaveBeenCalledWith({ companyId: expect.anything(), motivoId: DRAFT._id }, { $set: { motivoId: EXISTING._id } })
    expect(mocks.reasonUpdate).toHaveBeenCalledWith({ _id: EXISTING._id }, { $inc: { barradas: 1 } })
    expect(mocks.reasonUpdate).toHaveBeenCalledWith({ _id: DRAFT._id }, { $set: expect.objectContaining({ mescladoNo: EXISTING._id }) })
  })

  it('novo: o texto é reescrito pelo agente e o original fica guardado', async () => {
    mocks.generate.mockResolvedValue({ ok: true, text: JSON.stringify({ texto: 'Empresas que só vendem por franquia', igualA: null }) })
    expect(await refineReason(COMPANY, DRAFT._id)).toBe('rewritten')
    expect(mocks.reasonUpdate).toHaveBeenCalledWith(expect.objectContaining({ _id: DRAFT._id }), { $set: { texto: 'Empresas que só vendem por franquia', textoOriginal: DRAFT.texto, origem: 'agente' } })
  })

  it('edição manual feita enquanto a IA redigia prevalece: a reescrita só vale se o texto ainda for o do rascunho (ZC-52)', async () => {
    mocks.generate.mockResolvedValue({ ok: true, text: JSON.stringify({ texto: 'Empresas que só vendem por franquia', igualA: null }) })
    mocks.reasonUpdate.mockResolvedValue({ modifiedCount: 0 })
    expect(await refineReason(COMPANY, DRAFT._id)).toBe('kept')
    expect(mocks.reasonUpdate).toHaveBeenCalledWith({ _id: DRAFT._id, origem: 'pessoa', mescladoEm: null, texto: DRAFT.texto }, expect.anything())
    expect(mocks.leadUpdateMany).not.toHaveBeenCalled()
  })

  it('falha da IA mantém o texto da pessoa', async () => {
    mocks.generate.mockResolvedValue({ ok: false, error: 'indisponível' })
    expect(await refineReason(COMPANY, DRAFT._id)).toBe('kept')
    expect(mocks.reasonUpdate).not.toHaveBeenCalled()
  })
})
