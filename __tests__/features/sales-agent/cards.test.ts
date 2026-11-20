import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  deleted: null as Record<string, unknown> | null,
  findOneAndDelete: vi.fn(),
  recordAudit: vi.fn(),
  publish: vi.fn(),
}))

const chain = (value: () => unknown) => {
  const query = { select: () => query, sort: () => query, limit: () => query, lean: () => Promise.resolve(value()) }
  return query
}

vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/pusher/channels', () => ({ publishCompanyEvent: mocks.publish }))
vi.mock('@/lib/db/models/SalesAgentSettings', () => ({ SalesAgentSettings: { findOne: () => chain(() => ({ ativo: true, conhecimento: { familiaAtributo: 'linha' } })), updateOne: vi.fn() } }))
vi.mock('@/lib/db/models/SalesAgentCard', () => ({
  SalesAgentCard: { findOneAndDelete: (...args: unknown[]) => ({ lean: () => mocks.findOneAndDelete(...args) }) },
}))
vi.mock('@/lib/db/models/Product', () => ({ Product: { countDocuments: vi.fn(async () => 4) } }))
vi.mock('@/features/custom-fields/services/custom-field-service', () => ({
  getActiveCustomFields: vi.fn(async () => [{ chave: 'linha', rotulo: 'Linha', tipo: 'lista', opcoes: ['Lanches', 'Porções'], interno: false, permissao: null }]),
}))
vi.mock('@/features/ai/server/settings', () => ({
  loadAiFeature: vi.fn(async () => ({ settings: { enabled: true, provider: 'gemini', model: 'm' } })),
  availabilityOf: vi.fn(async () => ({ available: true, reason: null })),
}))

import { DELETE } from '@/app/api/[slug]/settings/sales-agent/cards/[familia]/route'
import { AuthorizationError } from '@/lib/auth/errors'
import { companyCtx, IDS } from '../../helpers/auth'

const params = (familia: string) => ({ params: Promise.resolve({ slug: 'acme', familia: encodeURIComponent(familia) }) })
const req = (familia: string) => new NextRequest(`http://x/api/acme/settings/sales-agent/cards/${encodeURIComponent(familia)}`, { method: 'DELETE' })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requireCompany.mockResolvedValue(companyCtx(['admin'], []))
  mocks.findOneAndDelete.mockResolvedValue({ _id: 'card1', familia: 'Porções', paraQueServe: 'Acompanhar', ativa: true, familiaSuperior: null })
})

describe('excluir ficha (aba Conhecimento)', () => {
  it('slug inexistente ou sem acesso → 404', async () => {
    mocks.requireCompany.mockRejectedValue(new AuthorizationError(404))
    expect((await DELETE(req('Porções'), params('Porções'))).status).toBe(404)
  })

  it('sem sales_agent.configure → 403', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['vendedor'], [IDS.branch1]))
    expect((await DELETE(req('Porções'), params('Porções'))).status).toBe(403)
    expect(mocks.findOneAndDelete).not.toHaveBeenCalled()
  })

  it('exclui a ficha, a família volta a "Sem ficha", com auditoria e evento', async () => {
    const res = await DELETE(req('Porções'), params('Porções'))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.data).toMatchObject({ id: null, familia: 'Porções', ativa: false, paraQueServe: '', produtos: 4 })
    expect(mocks.findOneAndDelete).toHaveBeenCalledWith(expect.objectContaining({ familia: 'Porções' }))
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ acao: 'EXCLUIR', entidade: 'AgenteVendedor', antes: expect.objectContaining({ familia: 'Porções' }), depois: { familia: 'Porções', ficha: false } }))
    expect(mocks.publish).toHaveBeenCalledWith(expect.objectContaining({ companyId: IDS.companyA, payload: { fichas: true } }))
  })

  it('família sem ficha → 404', async () => {
    mocks.findOneAndDelete.mockResolvedValue(null)
    expect((await DELETE(req('Lanches'), params('Lanches'))).status).toBe(404)
    expect(mocks.recordAudit).not.toHaveBeenCalled()
  })
})
