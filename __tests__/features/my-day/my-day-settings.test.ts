import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { IDS, companyCtx } from '../../helpers/auth'

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  portfolioSettings: null as null | Record<string, unknown>,
  user: { telefone: '' },
  preference: null as null | { resumoMatinal: { receber: boolean | null } },
  recordAudit: vi.fn(),
  templates: [] as Array<Record<string, unknown>>,
  number: { id: 'abababababababababababab', ativo: true } as Record<string, unknown> | 'inactive' | null,
  templatesNumber: vi.fn(),
}))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/features/portfolios/services/events', () => ({ publishPortfoliosChanged: vi.fn() }))
vi.mock('@/lib/db/models/PortfolioSettings', () => ({
  PortfolioSettings: {
    findOne: () => ({ select: () => ({ lean: async () => mocks.portfolioSettings }) }),
    updateOne: async (_filter: unknown, { $set }: { $set: Record<string, unknown> }) => void (mocks.portfolioSettings = { ...(mocks.portfolioSettings ?? {}), ...$set }),
  },
}))
vi.mock('@/lib/db/models/User', () => ({
  User: { findById: () => ({ select: () => ({ lean: async () => mocks.user }) }), updateOne: async (_filter: unknown, { $set }: { $set: { telefone: string } }) => void (mocks.user = { telefone: $set.telefone }) },
}))
vi.mock('@/lib/db/models/UserPreference', () => ({
  UserPreference: {
    findOne: () => ({ select: () => ({ lean: async () => mocks.preference }) }),
    updateOne: async (_filter: unknown, { $set }: { $set: { resumoMatinal: { receber: boolean } } }) => void (mocks.preference = { resumoMatinal: $set.resumoMatinal }),
  },
}))
vi.mock('@/features/campaigns/services/campaign-template-service', () => ({ listApprovedTemplates: async (_ctx: unknown, _refresh: unknown, numberId: unknown) => (mocks.templatesNumber(numberId), { templates: mocks.templates }) }))
vi.mock('@/features/whatsapp/numbers/credentials', async () => (await import('../../helpers/whatsapp-numbers')).numberCredentialsMock(() => mocks.number as never))

import { GET as settingsGet, PUT as settingsPut } from '@/app/api/[slug]/settings/morning-summary/route'
import { GET as preferencesGet, PUT as preferencesPut } from '@/app/api/[slug]/my-day/preferences/route'
import { AuthorizationError } from '@/lib/auth/errors'

const params = { params: Promise.resolve({ slug: 'acme' }) }
const get = (path: string) => new NextRequest(`http://x/api/acme/${path}`)
const put = (path: string, body: unknown) => new NextRequest(`http://x/api/acme/${path}`, { method: 'PUT', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } })
const NUMBER = 'abababababababababababab'
const TEMPLATE = { templateId: 't1', name: 'resumo_dia', language: 'pt_BR', header: null, body: { text: 'Bom dia, {{1}}!' }, buttons: [], footer: null, category: 'UTILITY' }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.portfolioSettings = null
  mocks.user = { telefone: '' }
  mocks.preference = null
  mocks.number = { id: NUMBER, ativo: true }
  mocks.templates = [TEMPLATE, { ...TEMPLATE, templateId: 't2', header: { format: 'IMAGE' } }]
})

describe('Configurações › Carteira › Resumo matinal (issue #90)', () => {
  it('sem configuração: ligado, 07:00, de segunda a sexta, sem template; 404 sem acesso', async () => {
    mocks.requireCompany.mockRejectedValueOnce(new AuthorizationError(404, 'Não encontrado'))
    expect((await settingsGet(get('settings/morning-summary'), params)).status).toBe(404)
    mocks.requireCompany.mockResolvedValueOnce(companyCtx(['diretoria']))
    const response = await settingsGet(get('settings/morning-summary'), params)
    // ZC-37: sem número de envio escolhido, o resumo ligado avisa na tela.
    expect((await response.json()).data).toEqual({ ativo: true, horario: '07:00', dias: [1, 2, 3, 4, 5], whatsappNumberId: null, template: null, avisoNumero: 'Escolha o número de envio nas configurações.' })
  })

  it('só quem altera as configurações grava; a alteração é auditada com o template', async () => {
    const body = { ativo: true, horario: '06:30', dias: [1, 3, 5], whatsappNumberId: NUMBER, template: { templateId: 't1', variaveis: { 'body.1': { tipo: 'vendedor', campo: 'primeiroNome' } } } }
    mocks.requireCompany.mockResolvedValueOnce(companyCtx(['gerente']))
    expect((await settingsPut(put('settings/morning-summary', body), params)).status).toBe(403)
    mocks.requireCompany.mockResolvedValueOnce(companyCtx(['diretoria']))
    const response = await settingsPut(put('settings/morning-summary', body), params)
    expect(response.status).toBe(200)
    expect((await response.json()).data).toMatchObject({ horario: '06:30', dias: [1, 3, 5], template: { templateId: 't1', name: 'resumo_dia' } })
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'ConfiguracaoCarteira', companyId: IDS.companyA, depois: { resumoMatinal: { ativo: true, horario: '06:30', dias: [1, 3, 5], whatsappNumberId: NUMBER, template: 'resumo_dia' } } }))
    // O template é conferido na WABA do número de envio.
    expect(mocks.templatesNumber).toHaveBeenCalledWith(NUMBER)
  })

  it('ZC-37: ligado sem número de envio → 400 no campo; número desativado → 409 sem gravar; aviso do número gravado desativado', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['diretoria']))
    const missing = await settingsPut(put('settings/morning-summary', { ativo: true, horario: '07:00', dias: [1], template: null }), params)
    expect(missing.status).toBe(400)
    mocks.number = 'inactive'
    const inactive = await settingsPut(put('settings/morning-summary', { ativo: true, horario: '07:00', dias: [1], template: null, whatsappNumberId: NUMBER }), params)
    expect(inactive.status).toBe(409)
    expect((await inactive.json()).code).toBe('WHATSAPP_NUMBER_INACTIVE')
    expect(mocks.recordAudit).not.toHaveBeenCalled()
    mocks.portfolioSettings = { resumoMatinal: { ativo: true, horario: '07:00', dias: [1], template: null, whatsappNumberId: NUMBER } }
    const read = await (await settingsGet(get('settings/morning-summary'), params)).json()
    expect(read.data).toMatchObject({ whatsappNumberId: NUMBER, avisoNumero: 'O número de envio configurado está desativado.' })
  })

  it('template com mídia no cabeçalho ou com variável sem origem é recusado', async () => {
    mocks.requireCompany.mockResolvedValueOnce(companyCtx(['diretoria']))
    const media = await settingsPut(put('settings/morning-summary', { ativo: true, horario: '07:00', dias: [1], whatsappNumberId: NUMBER, template: { templateId: 't2', variaveis: {} } }), params)
    expect(media.status).toBe(422)
    mocks.requireCompany.mockResolvedValueOnce(companyCtx(['diretoria']))
    const incomplete = await settingsPut(put('settings/morning-summary', { ativo: true, horario: '07:00', dias: [1], whatsappNumberId: NUMBER, template: { templateId: 't1', variaveis: {} } }), params)
    expect(incomplete.status).toBe(422)
  })
})

describe('Preferências do Meu dia (issue #90)', () => {
  it('o vendedor desliga o resumo; auditado. O celular só é lido (editado no "Meu perfil", #298)', async () => {
    mocks.user = { telefone: '5541999990000' }
    mocks.requireCompany.mockResolvedValueOnce(companyCtx(['vendedor']))
    const before = await (await preferencesGet(get('my-day/preferences'), params)).json()
    expect(before.data).toMatchObject({ celular: '5541999990000', receberResumo: true, empresa: { ativo: true, horario: '07:00' }, somenteLeitura: false })
    mocks.requireCompany.mockResolvedValueOnce(companyCtx(['vendedor']))
    const response = await preferencesPut(put('my-day/preferences', { celular: '(41) 98888-0000', receberResumo: false }), params)
    expect((await response.json()).data).toMatchObject({ celular: '5541999990000', receberResumo: false })
    expect(mocks.user).toEqual({ telefone: '5541999990000' })
    expect(mocks.preference).toEqual({ resumoMatinal: { receber: false } })
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'Usuario', antes: { receberResumo: true }, depois: { receberResumo: false } }))
  })

  it('sem o Meu dia, 403', async () => {
    mocks.requireCompany.mockResolvedValueOnce(companyCtx(['financeiro']))
    expect((await preferencesGet(get('my-day/preferences'), params)).status).toBe(403)
  })
})
