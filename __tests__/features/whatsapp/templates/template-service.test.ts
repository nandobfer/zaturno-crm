import { beforeEach, describe, expect, it, vi } from 'vitest'
import { memoryCollection } from '../../../helpers/mongo-memory'
import { companyCtx, IDS } from '../../../helpers/auth'

const mocks = vi.hoisted(() => ({
  templates: null as unknown as ReturnType<typeof import('../../../helpers/mongo-memory').memoryCollection>,
  syncs: null as unknown as ReturnType<typeof import('../../../helpers/mongo-memory').memoryCollection>,
  graph: vi.fn(),
  number: null as Record<string, unknown> | null,
  audit: vi.fn(),
  publish: vi.fn(),
  setNumberStatus: vi.fn(),
}))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }), logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/integrations/debug', () => ({ integrationDebug: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.audit }))
vi.mock('@/lib/storage/s3', () => ({ getFileBuffer: vi.fn(), getFileUrl: vi.fn(), getUploadUrl: vi.fn() }))
vi.mock('@/features/whatsapp/realtime', () => ({ publishWhatsAppEvent: mocks.publish }))
vi.mock('@/features/whatsapp/numbers/credentials', async () => ({
  ...(await (await import('../../../helpers/whatsapp-numbers')).numberCredentialsMock(() => mocks.number as never)),
  setNumberStatus: mocks.setNumberStatus,
}))
vi.mock('@/features/whatsapp/meta/graph-client', () => ({ graphRequest: mocks.graph }))
vi.mock('@/lib/db/models/WhatsAppNumber', () => ({ WhatsAppNumber: { find: () => ({ select: () => ({ lean: async () => [{ companyId: IDS.companyA }] }) }) } }))
vi.mock('@/lib/db/models/WhatsAppTemplate', () => ({
  get WhatsAppTemplate() { return mocks.templates },
  get WhatsAppTemplateSync() { return mocks.syncs },
}))

import { createCompanyTemplate, deleteCompanyTemplate, syncWabaTemplates, updateCompanyTemplate } from '@/features/whatsapp/templates/template-service'
import { templateFormSchema } from '@/features/settings/schemas/whatsapp-template.schema'

const NUMBER = { id: 'n1', companyId: IDS.companyA, wabaId: 'W1', phoneNumberId: 'P1', appId: 'A1', accessToken: 'tok', appSecret: 's', situacao: 'conectada', displayPhoneNumber: null }
const START = new Date('2026-11-20T12:00:00Z')
const OLD = new Date('2026-11-01T12:00:00Z')
const node = (id: string, status = 'APPROVED') => ({ id, name: `tpl_${id}`, language: 'pt_BR', status, category: 'MARKETING', components: [{ type: 'BODY', text: 'Olá' }] })
const page = (data: unknown, next?: string) => ({ ok: true, status: 200, data: { ...(data === undefined ? {} : { data }), ...(next ? { paging: { next } } : {}) } })
const stored = (templateId: string, over: Record<string, unknown> = {}) => ({
  templateId, wabaId: 'W1', name: `tpl_${templateId}`, language: 'pt_BR', category: 'MARKETING', status: 'APPROVED', rejectedReason: null, qualityScore: null,
  header: null, body: { text: 'Olá' }, footer: null, buttons: [], ownerCompanyId: null, lastSyncedAt: OLD, deletedAt: null, ...over,
})
const statusOf = (templateId: string) => mocks.templates.docs.find((doc) => doc.templateId === templateId)?.status
const form = templateFormSchema.parse({ name: 'promo_safra', category: 'MARKETING', body: 'Olá, veja a oferta.' })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.templates = memoryCollection([stored('1'), stored('2'), stored('9')])
  mocks.syncs = memoryCollection([])
  mocks.number = NUMBER
})

describe('sincronização dos templates da WABA', () => {
  it('leitura completa (todas as páginas): atualiza os lidos e marca DELETED os que sumiram', async () => {
    mocks.graph.mockResolvedValueOnce(page([node('1')], 'https://graph/next')).mockResolvedValueOnce(page([node('2', 'PAUSED')]))
    expect(await syncWabaTemplates(NUMBER as never, START)).toEqual({ ok: true, error: null })
    expect([statusOf('1'), statusOf('2'), statusOf('9')]).toEqual(['APPROVED', 'PAUSED', 'DELETED'])
    expect(mocks.syncs.docs[0]).toMatchObject({ wabaId: 'W1', lastSyncedAt: START, syncError: null })
  })

  it('200 sem a lista (corpo vazio ou truncado): falha sem apagar nada', async () => {
    mocks.graph.mockResolvedValueOnce(page(undefined))
    const result = await syncWabaTemplates(NUMBER as never, START)
    expect(result.ok).toBe(false)
    expect(result.error).toMatch(/Nada foi removido/)
    expect([statusOf('1'), statusOf('2'), statusOf('9')]).toEqual(['APPROVED', 'APPROVED', 'APPROVED'])
    expect(mocks.syncs.docs[0]?.syncError).toMatch(/Resposta inesperada/)
  })

  it('limite de páginas atingido (ainda há próxima): atualiza o que leu e não remove nenhum', async () => {
    mocks.graph.mockResolvedValue(page([node('1')], 'https://graph/next'))
    expect((await syncWabaTemplates(NUMBER as never, START)).ok).toBe(true)
    expect(mocks.graph).toHaveBeenCalledTimes(50)
    expect([statusOf('2'), statusOf('9')]).toEqual(['APPROVED', 'APPROVED'])
  })

  it('template gravado depois do início da leitura (criado no meio) não é removido', async () => {
    mocks.templates = memoryCollection([stored('1'), stored('novo', { lastSyncedAt: new Date(START.getTime() + 1000), status: 'PENDING' })])
    mocks.graph.mockResolvedValueOnce(page([node('1')]))
    await syncWabaTemplates(NUMBER as never, START)
    expect(statusOf('novo')).toBe('PENDING')
  })

  it('erro da Meta: grava o motivo e mantém tudo; token recusado (190) marca o número', async () => {
    mocks.graph.mockResolvedValueOnce({ ok: false, error: { httpStatus: 401, code: 190, message: 'Invalid OAuth' } })
    expect((await syncWabaTemplates(NUMBER as never, START)).ok).toBe(false)
    expect(statusOf('9')).toBe('APPROVED')
    expect(mocks.setNumberStatus).toHaveBeenCalledWith('n1', IDS.companyA, 'credenciais_invalidas', expect.stringContaining('Meta 190'))
  })
})

describe('criar, editar e excluir templates da empresa', () => {
  it('sem settings.whatsapp.templates → 403; sem número → 409 "não configurado"', async () => {
    await expect(createCompanyTemplate(companyCtx(['vendedor']), form)).rejects.toMatchObject({ status: 403 })
    mocks.number = null
    await expect(createCompanyTemplate(companyCtx(['admin']), form)).rejects.toMatchObject({ status: 409, code: 'WHATSAPP_NOT_CONFIGURED' })
    expect(mocks.graph).not.toHaveBeenCalled()
  })

  it('criar: a empresa vira dona, audita e publica; recusa da Meta → 422 com o motivo', async () => {
    mocks.graph.mockImplementation(async (path: string, options: { method?: string }) =>
      options.method === 'POST' ? { ok: true, status: 200, data: { id: '50', status: 'PENDING', category: 'MARKETING' } } : { ok: true, status: 200, data: node('50', 'PENDING') },
    )
    const dto = await createCompanyTemplate(companyCtx(['admin']), form)
    expect(dto).toMatchObject({ templateId: '50', ownedByCompany: true })
    expect(String(mocks.templates.docs.find((doc) => doc.templateId === '50')?.ownerCompanyId)).toBe(IDS.companyA)
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'TemplateWhatsApp', acao: 'CRIAR', entidadeId: '50' }))
    expect(mocks.publish).toHaveBeenCalledWith(IDS.companyA, 'whatsapp-templates-updated', { templateId: '50' })
    mocks.graph.mockResolvedValue({ ok: false, error: { httpStatus: 400, code: 100, message: 'Invalid parameter', details: 'Nome já existe' } })
    await expect(createCompanyTemplate(companyCtx(['admin']), form)).rejects.toMatchObject({ status: 422, code: 'TEMPLATE_REJECTED', details: { fieldErrors: [{ field: 'root', reason: 'Nome já existe' }] } })
  })

  it('ZC-37: o template é criado na WABA do número escolhido; número desativado → 409 sem tocar na Meta', async () => {
    mocks.graph.mockResolvedValue({ ok: true, status: 200, data: { id: '51', status: 'PENDING', category: 'MARKETING' } })
    await createCompanyTemplate(companyCtx(['admin']), form, 'n1').catch(() => undefined)
    expect(mocks.graph.mock.calls[0]![0]).toContain('W1')
    mocks.graph.mockClear()
    mocks.number = { ...NUMBER, ativo: false }
    await expect(createCompanyTemplate(companyCtx(['admin']), form, 'n1')).rejects.toMatchObject({ status: 409, code: 'WHATSAPP_NUMBER_INACTIVE' })
    expect(mocks.graph).not.toHaveBeenCalled()
  })

  it('só a empresa dona edita ou exclui: de outra empresa e criado fora do CRM → 403', async () => {
    mocks.templates = memoryCollection([stored('1', { ownerCompanyId: IDS.companyB }), stored('2')])
    await expect(updateCompanyTemplate(companyCtx(['admin']), '1', form)).rejects.toMatchObject({ status: 403, code: 'TEMPLATE_NOT_OWNED', message: 'Só a empresa que criou o template pode alterá-lo' })
    await expect(deleteCompanyTemplate(companyCtx(['admin']), '2')).rejects.toMatchObject({ status: 403, code: 'TEMPLATE_NOT_OWNED', message: expect.stringContaining('fora do CRM') })
    expect(mocks.graph).not.toHaveBeenCalled()
  })

  it('editar template em análise (PENDING) → 409; inexistente → 404', async () => {
    mocks.templates = memoryCollection([stored('1', { ownerCompanyId: IDS.companyA, status: 'PENDING' })])
    await expect(updateCompanyTemplate(companyCtx(['admin']), '1', form)).rejects.toMatchObject({ status: 409, code: 'TEMPLATE_NOT_EDITABLE' })
    await expect(updateCompanyTemplate(companyCtx(['admin']), 'x', form)).rejects.toMatchObject({ status: 404, code: 'TEMPLATE_NOT_FOUND' })
  })

  it('excluir o próprio: apaga na Meta, marca DELETED e audita', async () => {
    mocks.templates = memoryCollection([stored('1', { ownerCompanyId: IDS.companyA })])
    mocks.graph.mockResolvedValue({ ok: true, status: 200, data: { success: true } })
    expect(await deleteCompanyTemplate(companyCtx(['admin']), '1')).toEqual({ templateId: '1' })
    expect(mocks.graph).toHaveBeenCalledWith('W1/message_templates', expect.objectContaining({ method: 'DELETE', query: { hsm_id: '1', name: 'tpl_1' } }))
    expect(statusOf('1')).toBe('DELETED')
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({ acao: 'EXCLUIR' }))
  })
})
