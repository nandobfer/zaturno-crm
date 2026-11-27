import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  leads: vi.fn(),
  prospects: vi.fn(),
  clients: vi.fn(),
  reasons: vi.fn(),
}))

const { query } = vi.hoisted(() => ({
  query: (rows: (filter: unknown) => unknown) => (filter: unknown) => {
    const chain: Record<string, unknown> = { lean: async () => rows(filter) }
    chain.sort = chain.limit = chain.select = () => chain
    return chain
  },
}))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/Lead', () => ({ Lead: { find: query(mocks.leads) } }))
vi.mock('@/lib/db/models/GarimpeiroProspect', () => ({ GarimpeiroProspect: { find: query(mocks.prospects) } }))
vi.mock('@/lib/db/models/Client', () => ({ Client: { find: query(mocks.clients) } }))
vi.mock('@/lib/db/models/GarimpeiroReason', () => ({ GarimpeiroReason: { find: query(mocks.reasons) } }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: vi.fn() }))
vi.mock('@/lib/ai/generate', () => ({ generateAi: vi.fn() }))
vi.mock('@/features/ai/server/settings', () => ({ loadAiFeature: vi.fn() }))
vi.mock('@/features/garimpeiro/services/events', () => ({ publishGarimpeiroEvent: vi.fn() }))
vi.mock('@/features/garimpeiro/services/settings-service', () => ({ assertCanView: vi.fn(), assertCanConfigure: vi.fn() }))
vi.mock('@/features/users/services/user-display-names', () => ({ userDisplayNames: async () => new Map() }))

import { Types } from 'mongoose'
import { reasonExamples, reasonTexts } from '@/features/garimpeiro/services/reason-service'

const COMPANY = 'aaaaaaaaaaaaaaaaaaaaaaaa'
const KOMMO = new Types.ObjectId('eeeeeeeeeeeeeeeeeeeeeeee')
const RD = new Types.ObjectId('ffffffffffffffffffffffff')
const day = (n: number) => new Date(Date.UTC(2026, 10, n))
const client = (nome: string) => ({ _id: new Types.ObjectId(), razaoSocial: `${nome} Ltda`, nomeFantasia: nome })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.leads.mockReturnValue([])
  mocks.prospects.mockReturnValue([])
  mocks.clients.mockReturnValue([])
  mocks.reasons.mockReturnValue([])
})

describe('exemplos de empresas barradas por motivo (ZC-66)', () => {
  it('junta leads desqualificados e candidatas descartadas, do mais recente, at\u00e9 3 por motivo e sem repetir o nome', async () => {
    const [v4, mind7, agencia, outra] = [client('V4 Company'), client('Mind7Marketing'), client('Ag\u00eancia Y'), client('Ag\u00eancia Antiga')]
    const lead = (c: { _id: Types.ObjectId }, motivoId: Types.ObjectId, em: Date) => ({ clientId: c._id, garimpagem: { desqualificacao: { motivoId, em } } })
    mocks.leads.mockReturnValue([lead(mind7, KOMMO, day(27)), lead(v4, KOMMO, day(26)), lead(agencia, KOMMO, day(20)), lead(outra, KOMMO, day(1)), lead(v4, RD, day(25))])
    mocks.clients.mockReturnValue([v4, mind7, agencia, outra])
    mocks.prospects.mockReturnValue([
      { nome: 'Ag\u00eancia Z', detalhe: 'Selo parceiro oficial Kommo no rodap\u00e9', motivoId: KOMMO, em: new Date(Date.UTC(2026, 10, 26, 12)) },
      { nome: 'mind7 marketing', detalhe: 'repetida', motivoId: KOMMO, em: day(2) },
    ])
    const result = await reasonExamples(COMPANY, [String(KOMMO), String(RD)])
    expect(result.get(String(KOMMO))).toEqual([
      { nome: 'Mind7Marketing', sinal: null },
      { nome: 'Ag\u00eancia Z', sinal: 'Selo parceiro oficial Kommo no rodap\u00e9' },
      { nome: 'V4 Company', sinal: null },
    ])
    expect(result.get(String(RD))).toEqual([{ nome: 'V4 Company', sinal: null }])
  })

  it('sem ids v\u00e1lidos n\u00e3o consulta nada', async () => {
    expect((await reasonExamples(COMPANY, ['x'])).size).toBe(0)
    expect(mocks.leads).not.toHaveBeenCalled()
  })

  it('o texto do motivo mesclado \u00e9 o do motivo que o absorveu', async () => {
    const draft = new Types.ObjectId()
    mocks.reasons.mockReturnValueOnce([
      { _id: KOMMO, texto: 'Parceira Kommo', mescladoNo: null },
      { _id: draft, texto: 'rascunho', mescladoNo: RD },
    ])
    mocks.reasons.mockReturnValueOnce([{ _id: RD, texto: 'Parceira exclusiva de concorrente' }])
    const texts = await reasonTexts(COMPANY, [String(KOMMO), String(draft)])
    expect(texts.get(String(KOMMO))).toBe('Parceira Kommo')
    expect(texts.get(String(draft))).toBe('Parceira exclusiva de concorrente')
  })
})
