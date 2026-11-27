import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  prospect: vi.fn(),
  client: vi.fn(),
  contact: vi.fn(),
  leadExists: vi.fn(),
  texts: vi.fn(),
}))

const { one } = vi.hoisted(() => ({ one: (fn: (filter: unknown) => unknown) => (filter: unknown) => ({ select: () => ({ lean: async () => fn(filter) }) }) }))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/GarimpeiroProspect', () => ({ GarimpeiroProspect: { findOne: one(mocks.prospect) } }))
vi.mock('@/lib/db/models/Client', () => ({ Client: { findOne: one(mocks.client) } }))
vi.mock('@/lib/db/models/Contact', () => ({ Contact: { findOne: one(mocks.contact) } }))
vi.mock('@/lib/db/models/Lead', () => ({ Lead: { exists: mocks.leadExists } }))
vi.mock('@/features/garimpeiro/services/reason-service', () => ({ reasonTexts: mocks.texts }))

import { Types } from 'mongoose'
import { findDuplicate } from '@/features/garimpeiro/services/duplicates'

const COMPANY = 'aaaaaaaaaaaaaaaaaaaaaaaa'
const MOTIVO = new Types.ObjectId('eeeeeeeeeeeeeeeeeeeeeeee')
const TEXTO = 'Agência parceira de CRM concorrente (ex.: Kommo)'
const barred = { _id: new Types.ObjectId(), garimpagem: { barrada: { motivoId: MOTIVO } } }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.prospect.mockReturnValue(null)
  mocks.client.mockReturnValue(null)
  mocks.contact.mockReturnValue(null)
  mocks.leadExists.mockResolvedValue(null)
  mocks.texts.mockResolvedValue(new Map([[String(MOTIVO), TEXTO]]))
})

describe('duplicidade com empresas já desqualificadas (ZC-66)', () => {
  it('cliente barrado pelo CNPJ ou pelo nome devolve o motivo', async () => {
    mocks.client.mockReturnValue(barred)
    expect(await findDuplicate(COMPANY, { nome: 'Mind7Marketing', cnpj: '12.345.678/0001-95' })).toBe(`Empresa já desqualificada: ${TEXTO}`)
    expect(await findDuplicate(COMPANY, { nome: 'Mind7Marketing' })).toBe(`Empresa já desqualificada: ${TEXTO}`)
  })

  it('WhatsApp de contato de cliente barrado devolve o motivo', async () => {
    mocks.contact.mockReturnValue({ clientId: barred._id })
    mocks.client.mockReturnValue(barred)
    expect(await findDuplicate(COMPANY, { nome: 'Outra', whatsapp: '(31) 99876-5432' })).toBe(`Empresa já desqualificada: ${TEXTO}`)
  })

  it('site de uma empresa entregue e depois desqualificada (cliente da mesma execução) devolve o motivo', async () => {
    const runId = new Types.ObjectId()
    mocks.prospect.mockReturnValue({ resultado: 'entregue', motivo: null, motivoId: null, runId })
    mocks.client.mockImplementation((filter: Record<string, unknown>) => (String(filter['garimpagem.runId']) === String(runId) ? barred : null))
    expect(await findDuplicate(COMPANY, { nome: 'V4 Company', site: 'v4company.com' })).toBe(`Empresa já desqualificada: ${TEXTO}`)
  })

  it('candidata descartada por motivo devolve o motivo; entregue e não barrada segue como antes', async () => {
    mocks.prospect.mockReturnValueOnce({ resultado: 'descartada', motivo: 'desqualificacao', motivoId: MOTIVO, runId: new Types.ObjectId() })
    expect(await findDuplicate(COMPANY, { nome: 'Agência X', site: 'x.com' })).toBe(`Já descartada pelo motivo: ${TEXTO}`)
    mocks.prospect.mockReturnValueOnce({ resultado: 'entregue', motivo: null, motivoId: null, runId: new Types.ObjectId() })
    mocks.client.mockReturnValueOnce({ _id: new Types.ObjectId(), garimpagem: { barrada: null } })
    expect(await findDuplicate(COMPANY, { nome: 'Padaria Sol', site: 'padariasol.com.br' })).toBe('Empresa já entregue numa execução anterior')
  })

  it('cliente comum (não barrado) mantém as mensagens de duplicidade', async () => {
    mocks.client.mockReturnValue({ _id: new Types.ObjectId(), garimpagem: null })
    expect(await findDuplicate(COMPANY, { nome: 'Padaria Sol', cnpj: '12.345.678/0001-95' })).toBe('Já existe um cliente com este CNPJ')
    expect(mocks.texts).not.toHaveBeenCalled()
  })
})
