import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  getUploadUrl: vi.fn(),
}))

vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }), logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn(), logAuditAction: vi.fn(), AcaoAuditoria: {} }))
vi.mock('@/lib/storage/s3', () => ({ getUploadUrl: mocks.getUploadUrl, getFileUrl: vi.fn(async () => 'https://s3/get') }))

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
})

describe('GET /api/{slug}/campaigns/whatsapp-templates', () => {
  it('templates do WhatsApp em desenvolvimento: lista vazia com o aviso', async () => {
    const res = await GET(new NextRequest('http://x/api/acme/campaigns/whatsapp-templates'), params)
    expect(res.status).toBe(200)
    expect((await res.json()).data).toEqual({ registrationId: '', isGlobalWaba: false, numero: '—', templates: [], lastSyncedAt: null, syncError: 'Templates do WhatsApp em desenvolvimento' })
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

  it('sem template não submete; com templates em desenvolvimento, nenhum template está disponível', async () => {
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
