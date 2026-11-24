import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  getUploadUrl: vi.fn(),
  number: null as Record<string, unknown> | null,
  templates: [] as Array<Record<string, unknown>>,
}))

vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }), logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn(), logAuditAction: vi.fn(), AcaoAuditoria: {} }))
vi.mock('@/lib/storage/s3', () => ({ getUploadUrl: mocks.getUploadUrl, getFileUrl: vi.fn(async () => 'https://s3/get') }))
vi.mock('@/features/whatsapp/numbers/credentials', async () => (await import('../../helpers/whatsapp-numbers')).numberCredentialsMock(() => mocks.number as never))
vi.mock('@/lib/db/models/WhatsAppTemplate', () => ({
  WhatsAppTemplate: { find: () => ({ lean: async () => mocks.templates }) },
  WhatsAppTemplateSync: { findOne: () => ({ lean: async () => ({ wabaId: 'w1', lastSyncedAt: new Date(), syncError: null }) }) },
}))

const NUMBER = { id: 'n1', companyId: 'c1', wabaId: 'w1', phoneNumberId: 'p1', appId: 'a1', accessToken: 't', appSecret: 's', situacao: 'conectada', displayPhoneNumber: '+55 11 4000-0000' }
const template = (templateId: string, status: string, category = 'MARKETING') => ({
  templateId, wabaId: 'w1', name: `tpl_${templateId}`, language: 'pt_BR', category, status, rejectedReason: null, qualityScore: null,
  header: null, body: { text: 'Olá' }, footer: null, buttons: [], ownerCompanyId: null, lastSyncedAt: new Date(), deletedAt: null,
})

import { GET } from '@/app/api/[slug]/campaigns/whatsapp-templates/route'
import { POST as uploadUrl } from '@/app/api/[slug]/campaigns/header-media/upload-url/route'
import { assertCampaignTemplate } from '@/features/campaigns/services/campaign-template-service'
import { AuthorizationError } from '@/lib/auth/errors'
import { companyCtx, IDS } from '../../helpers/auth'

const params = { params: Promise.resolve({ slug: 'acme' }) }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requireCompany.mockResolvedValue(companyCtx(['vendedor']))
  mocks.getUploadUrl.mockResolvedValue('https://s3/put')
  mocks.number = null
  mocks.templates = []
})

describe('GET /api/{slug}/campaigns/whatsapp-templates', () => {
  it('empresa sem número de WhatsApp: lista vazia com o aviso "não configurado"', async () => {
    const res = await GET(new NextRequest('http://x/api/acme/campaigns/whatsapp-templates'), params)
    expect(res.status).toBe(200)
    expect((await res.json()).data).toEqual({ registrationId: '', isGlobalWaba: false, numero: '—', templates: [], lastSyncedAt: null, syncError: 'O WhatsApp não está configurado para esta empresa.' })
  })

  it('com número: só os aprovados de Marketing/Utilidade da WABA da empresa', async () => {
    mocks.number = NUMBER
    mocks.templates = [template('1', 'APPROVED'), template('2', 'PENDING'), template('3', 'APPROVED', 'AUTHENTICATION'), template('4', 'APPROVED', 'UTILITY')]
    const { data } = await (await GET(new NextRequest('http://x/api/acme/campaigns/whatsapp-templates'), params)).json()
    expect(data.numero).toBe('+55 11 4000-0000')
    expect(data.templates.map((item: { templateId: string }) => item.templateId).sort()).toEqual(['1', '4'])
  })

  it('ZC-37: ?numero= lista os templates daquele número; número de outra empresa → 404; desativado → 409', async () => {
    mocks.number = NUMBER
    mocks.templates = [template('1', 'APPROVED')]
    const own = await (await GET(new NextRequest('http://x/api/acme/campaigns/whatsapp-templates?numero=n1'), params)).json()
    expect(own.data.templates).toHaveLength(1)
    expect((await GET(new NextRequest('http://x/api/acme/campaigns/whatsapp-templates?numero=outro'), params)).status).toBe(404)
    mocks.number = 'inactive' as never
    const inactive = await GET(new NextRequest('http://x/api/acme/campaigns/whatsapp-templates?numero=n1'), params)
    expect(inactive.status).toBe(409)
    expect((await inactive.json()).code).toBe('WHATSAPP_NUMBER_INACTIVE')
  })

  it('leitura com campaigns.view; sem ela → 403; sem acesso → 404', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['diretoria']))
    expect((await GET(new NextRequest('http://x'), params)).status).toBe(200)
    mocks.requireCompany.mockResolvedValue(companyCtx([]))
    expect((await GET(new NextRequest('http://x'), params)).status).toBe(403)
    mocks.requireCompany.mockRejectedValue(new AuthorizationError(404))
    expect((await GET(new NextRequest('http://x'), params)).status).toBe(404)
  })
})

describe('submissão: template da campanha', () => {
  const value = { templateId: 't-ok', nome: 'oferta', idioma: 'pt_BR', categoria: 'MARKETING' as const, midiaCabecalho: null, variaveis: {} }

  it('sem template não submete; sem número, nenhum template está disponível', async () => {
    const ctx = companyCtx(['gerente'])
    await expect(assertCampaignTemplate(ctx, null)).rejects.toMatchObject({ status: 409, code: 'NO_TEMPLATE' })
    await expect(assertCampaignTemplate(ctx, value)).rejects.toMatchObject({
      status: 409,
      code: 'TEMPLATE_UNAVAILABLE',
      message: 'O template "oferta" não está disponível para esta empresa. Escolha outro na etapa WhatsApp.',
    })
  })
})

describe('POST /api/{slug}/campaigns/header-media/upload-url', () => {
  const post = (body: unknown) => uploadUrl(new NextRequest('http://x', { method: 'POST', body: JSON.stringify(body) }), params)

  it('gera a chave sob o prefixo da empresa e valida o arquivo pelo formato do cabeçalho', async () => {
    const res = await post({ format: 'IMAGE', fileName: 'Promoção safra.png', mimeType: 'image/png', fileSize: 1000 })
    expect(res.status).toBe(200)
    const { data } = await res.json()
    expect(data.storageKey).toMatch(new RegExp(`^companies/${IDS.companyA}/campaigns/header-media/.+-Promocao-safra\\.png$`))
    expect(data.uploadUrl).toBe('https://s3/put')
    expect((await post({ format: 'IMAGE', fileName: 'video.mp4', mimeType: 'video/mp4', fileSize: 1000 })).status).toBe(422)
  })
})
