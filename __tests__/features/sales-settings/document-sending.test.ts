import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const NUMBER_A = 'aaaaaaaaaaaaaaaaaaaaaaa1'
const NUMBER_B = 'bbbbbbbbbbbbbbbbbbbbbbb2'
const CONTACT = 'cccccccccccccccccccccccc'

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  settings: null as Record<string, unknown> | null,
  conversations: [] as Array<{ whatsappNumberId: string }>,
  activeIds: [] as string[],
  check: { ok: true, numberId: '' } as { ok: true; numberId: string } | { ok: false; problema: string },
  requireNumber: vi.fn(),
  recordAudit: vi.fn(),
  publish: vi.fn(),
}))

const chain = (value: () => unknown) => {
  const query = { sort: () => query, select: () => query, lean: async () => value() }
  return query
}

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/features/whatsapp/realtime', () => ({ publishWhatsAppEvent: mocks.publish }))
vi.mock('@/features/whatsapp/numbers/credentials', () => ({ requireCompanyNumber: mocks.requireNumber }))
vi.mock('@/features/whatsapp/numbers/sending-number', () => ({ sendingNumberProblem: vi.fn(async () => mocks.check) }))
vi.mock('@/lib/db/models/SalesSettings', () => ({
  SalesSettings: {
    findOne: () => chain(() => mocks.settings),
    findOneAndUpdate: (_filter: unknown, update: { $set: Record<string, unknown> }) => {
      mocks.settings = { _id: 's1', ...update.$set }
      return chain(() => mocks.settings)
    },
  },
}))
vi.mock('@/lib/db/models/Conversation', () => ({ Conversation: { find: () => chain(() => mocks.conversations) } }))
vi.mock('@/lib/db/models/WhatsAppNumber', () => ({ WhatsAppNumber: { find: () => chain(() => mocks.activeIds.map((id) => ({ _id: id }))) } }))

import { documentNumberFor } from '@/features/sales-settings/services/document-sending-service'
import { GET, PUT } from '@/app/api/[slug]/settings/document-sending/route'
import { AuthorizationError } from '@/lib/auth/errors'
import { DomainError } from '@/lib/auth/company-route'
import { companyCtx, IDS } from '../../helpers/auth'

const params = { params: Promise.resolve({ slug: 'acme' }) }
const put = (body: unknown) => new NextRequest('http://x/api/acme/settings/document-sending', { method: 'PUT', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.settings = { envioDocumentos: { whatsappNumberId: NUMBER_B, regra: 'conversa_recente' } }
  mocks.conversations = []
  mocks.activeIds = []
  mocks.check = { ok: true, numberId: NUMBER_B }
  mocks.requireCompany.mockResolvedValue(companyCtx(['admin']))
})

describe('documentNumberFor (ZC-37: número da proposta e da cotação)', () => {
  it('conversa_recente: a conversa mais recente do contato num número ATIVO tem prioridade', async () => {
    mocks.conversations = [{ whatsappNumberId: 'dddddddddddddddddddddddd' }, { whatsappNumberId: NUMBER_A }]
    mocks.activeIds = [NUMBER_A]
    expect(await documentNumberFor(IDS.companyA, CONTACT)).toBe(NUMBER_A)
  })

  it('sem conversa em número ativo, ou com a regra numero_configurado, usa o número configurado', async () => {
    mocks.conversations = [{ whatsappNumberId: NUMBER_A }]
    mocks.activeIds = []
    expect(await documentNumberFor(IDS.companyA, CONTACT)).toBe(NUMBER_B)
    mocks.activeIds = [NUMBER_A]
    mocks.settings = { envioDocumentos: { whatsappNumberId: NUMBER_B, regra: 'numero_configurado' } }
    expect(await documentNumberFor(IDS.companyA, CONTACT)).toBe(NUMBER_B)
  })

  it('número configurado ausente, desativado ou removido → 409 com a mensagem acionável', async () => {
    mocks.check = { ok: false, problema: 'O número de envio configurado está desativado.' }
    await expect(documentNumberFor(IDS.companyA, CONTACT)).rejects.toMatchObject({
      status: 409,
      code: 'DOCUMENT_SENDING_NUMBER_UNAVAILABLE',
      message: 'O número de envio configurado está desativado. Ajuste em Configurações › Vendas › Envio pelo WhatsApp.',
    })
  })
})

describe('/api/{slug}/settings/document-sending', () => {
  it('GET devolve número, regra e o aviso do número', async () => {
    mocks.check = { ok: false, problema: 'O número de envio configurado foi removido.' }
    const body = await (await GET(new NextRequest('http://x'), params)).json()
    expect(body.data).toMatchObject({ whatsappNumberId: NUMBER_B, regra: 'conversa_recente', avisoNumero: 'O número de envio configurado foi removido.' })
  })

  it('PUT grava, audita antes/depois e publica; número desativado → 409 sem gravar', async () => {
    const res = await PUT(put({ whatsappNumberId: NUMBER_A, regra: 'numero_configurado' }), params)
    expect(res.status).toBe(200)
    expect(mocks.requireNumber).toHaveBeenCalledWith(IDS.companyA, NUMBER_A)
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'ConfiguracaoVendas', depois: { envioDocumentos: { whatsappNumberId: NUMBER_A, regra: 'numero_configurado' } } }))
    expect(mocks.publish).toHaveBeenCalled()
    vi.clearAllMocks()
    mocks.requireNumber.mockRejectedValue(new DomainError(409, 'O número de WhatsApp escolhido está desativado.', 'WHATSAPP_NUMBER_INACTIVE'))
    expect((await PUT(put({ whatsappNumberId: NUMBER_A, regra: 'numero_configurado' }), params)).status).toBe(409)
    expect(mocks.recordAudit).not.toHaveBeenCalled()
  })

  it('sem settings.sales.preferences.edit → 403; slug inexistente ou sem acesso → 404', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['vendedor']))
    expect((await PUT(put({ whatsappNumberId: NUMBER_A, regra: 'conversa_recente' }), params)).status).toBe(403)
    mocks.requireCompany.mockRejectedValue(new AuthorizationError(404))
    expect((await GET(new NextRequest('http://x'), params)).status).toBe(404)
  })
})
