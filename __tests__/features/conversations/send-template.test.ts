import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  listSendableCompany: vi.fn(),
  conversation: null as Record<string, unknown> | null,
  contact: null as Record<string, unknown> | null,
  messageCreate: vi.fn(),
  messageFindOneAndUpdate: vi.fn(),
  sendOutbound: vi.fn(),
  getFileUrl: vi.fn(),
  findSendable: vi.fn(),
}))

const chain = (value: unknown) => {
  const query = { select: () => query, sort: () => query, limit: () => query, lean: () => Promise.resolve(typeof value === 'function' ? (value as () => unknown)() : value) }
  return query
}

vi.mock('@/lib/db/models/WhatsAppWebInstance', async () => (await import('../../helpers/whatsapp-web')).noWebInstancesMock())
vi.mock('@/features/whatsapp/costs/spend-guard', () => ({ assertSpendAllows: vi.fn(async () => undefined), checkSpendGuard: vi.fn(async () => ({ allowed: true })) }))
vi.mock('@/features/clients/services/client-contact', () => ({ touchClientContact: vi.fn(async () => undefined) }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), warn: vi.fn() }) }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn(), AcaoAuditoria: {}, logAuditAction: vi.fn() }))
vi.mock('@/lib/storage/s3', () => ({ getFileUrl: mocks.getFileUrl, getUploadUrl: vi.fn() }))
vi.mock('@/features/users/services/user-display-names', () => ({ userDisplayNames: vi.fn(async () => new Map()) }))
vi.mock('@/features/whatsapp/outbound', () => ({ sendOutbound: mocks.sendOutbound, WHATSAPP_NOT_CONFIGURED: 'WHATSAPP_NOT_CONFIGURED' }))
vi.mock('@/features/conversations/services/template-service', () => ({ findSendableTemplate: mocks.findSendable }))
vi.mock('@/features/whatsapp/templates/template-service', () => ({ findApprovedCompanyTemplate: vi.fn(async () => null), listSendableCompanyTemplates: mocks.listSendableCompany }))
vi.mock('@/features/whatsapp/numbers/credentials', async () => (await import('../../helpers/whatsapp-numbers')).numberCredentialsMock(() => null))
// Número da conversa ativo (ZC-37): o bloqueio por número tem teste próprio em conversations.test.ts.
vi.mock('@/features/conversations/services/conversation-number', () => ({ assertConversationNumberUsable: vi.fn(async () => undefined) }))
vi.mock('@/features/conversations/services/conversation-events', () => ({
  publishConversationUpdated: vi.fn(),
  publishToConversation: vi.fn(),
  publishConversationOwnership: vi.fn(),
  recordConversationEvent: vi.fn(),
}))
vi.mock('@/lib/db/models/Conversation', () => ({ Conversation: { findOne: () => chain(() => mocks.conversation), findById: () => chain(() => mocks.conversation), updateOne: vi.fn() } }))
vi.mock('@/lib/db/models/Contact', () => ({ Contact: { findOne: () => chain(() => mocks.contact) } }))
vi.mock('@/lib/db/models/Client', () => ({ Client: { exists: vi.fn(async () => null), findOne: () => chain(null) } }))
vi.mock('@/lib/db/models/Message', () => ({
  Message: {
    create: mocks.messageCreate,
    updateOne: vi.fn(),
    find: () => chain([]),
    findOne: () => chain(null),
    findOneAndUpdate: (...a: unknown[]) => chain(() => mocks.messageFindOneAndUpdate(...a)),
  },
}))

import { sendMessage } from '@/features/conversations/services/send-service'
import { companyCtx, IDS } from '../../helpers/auth'

const CONV = 'c0000000000000000000000c'
const PREFIX = `companies/${IDS.companyA}/conversations/${CONV}/`
const tpl = (over: Record<string, unknown> = {}) => ({
  templateId: 't1', name: 'proposta', language: 'pt_BR', category: 'UTILITY', header: { format: 'IMAGE', exampleUrl: null }, body: 'Oi {{1}}', bodyExamples: ['Ana'], footer: null,
  buttons: [{ type: 'URL', text: 'Abrir', url: 'https://x.com/{{1}}' }], suportado: true, motivo: null, ...over,
})
const input = (over: Record<string, unknown> = {}) => ({
  tipo: 'template' as const, templateId: 't1', templateName: 'proposta', language: 'pt_BR', parametros: { '1': 'João' },
  midiaCabecalho: { storageKey: `${PREFIX}foto.png`, mimeType: 'image/png', fileName: 'foto.png', fileSize: 100 },
  parametrosBotoes: [{ index: 0, subType: 'url' as const, value: 'P9' }], ...over,
})

beforeEach(() => {
  vi.clearAllMocks()
  // Janela fechada: só template.
  mocks.conversation = { _id: CONV, companyId: IDS.companyA, contactId: 'ct1', clientId: 'cl1', filialId: IDS.branch1, responsavelId: IDS.user, janelaExpiraEm: new Date(Date.now() - 1000), naoLidas: [], whatsappNumberId: 'abababababababababababab' }
  mocks.contact = { _id: 'ct1', companyId: IDS.companyA, clientId: 'cl1', celular: '5541999990000', optOutEm: null }
  mocks.getFileUrl.mockResolvedValue('https://storage/assinada')
  mocks.findSendable.mockResolvedValue(tpl())
  mocks.messageCreate.mockImplementation(async (doc: Record<string, unknown>) => ({ toObject: () => ({ ...doc, _id: 'e0000000000000000000000e' }) }))
  mocks.messageFindOneAndUpdate.mockImplementation((_f: unknown, update: { $set: Record<string, unknown> }) => ({ _id: 'e0000000000000000000000e', direcao: 'saida', autor: 'usuario', tipo: 'template', conteudo: {}, enviadaEm: new Date(), ...update.$set }))
  mocks.sendOutbound.mockResolvedValue({ status: 'sent', providerMessageId: 'wamid.T' })
})

describe('envio de template pelo atendimento', () => {
  it('janela fechada: envia com idioma, cabeçalho de mídia (URL assinada) e botão; grava o texto renderizado', async () => {
    await sendMessage(companyCtx(['vendedor']), CONV, input())
    expect(mocks.sendOutbound.mock.calls[0]![0].payload).toEqual({
      type: 'template', templateName: 'proposta', language: 'pt_BR', parameters: { '1': 'João' },
      headerMedia: { type: 'image', link: 'https://storage/assinada' }, buttonParameters: [{ index: 0, subType: 'url', value: 'P9' }],
    })
    expect(mocks.messageCreate.mock.calls[0]![0].conteudo).toMatchObject({ texto: 'Oi João', templateId: 't1', midia: { mediaType: 'image', storageKey: `${PREFIX}foto.png` } })
    // ZC-37: o template é conferido na WABA do número da conversa e o envio sai por ele.
    expect(mocks.findSendable).toHaveBeenCalledWith(expect.anything(), 't1', 'abababababababababababab')
    expect(mocks.sendOutbound.mock.calls[0]![0].whatsappNumberId).toBe('abababababababababababab')
    expect(mocks.sendOutbound.mock.calls[0]![0].origem).toBe('manual')
  })

  it('recusa template com variável faltando ou sem o arquivo do cabeçalho', async () => {
    await expect(sendMessage(companyCtx(['vendedor']), CONV, input({ parametros: {} }))).rejects.toMatchObject({ status: 422, code: 'TEMPLATE_VARIABLES_MISSING' })
    await expect(sendMessage(companyCtx(['vendedor']), CONV, input({ midiaCabecalho: undefined }))).rejects.toMatchObject({ status: 422, code: 'TEMPLATE_HEADER_MEDIA_REQUIRED' })
    expect(mocks.sendOutbound).not.toHaveBeenCalled()
  })

  it('lista do compositor: sem conversations.send_template → 403; sem número → 409; com número, suportados primeiro', async () => {
    const actual = await vi.importActual<typeof import('@/features/conversations/services/template-service')>('@/features/conversations/services/template-service')
    await expect(actual.listSendableTemplates(companyCtx([]))).rejects.toMatchObject({ status: 403 })
    mocks.listSendableCompany.mockResolvedValue({ registrationId: '', templates: [], numero: '—', isGlobalWaba: false, lastSyncedAt: null, syncError: 'x' })
    await expect(actual.listSendableTemplates(companyCtx(['vendedor']))).rejects.toMatchObject({ status: 409, code: 'WHATSAPP_NOT_CONFIGURED' })
    const tpl = (name: string, header: unknown = null) => ({ templateId: name, name, language: 'pt_BR', category: 'MARKETING', status: 'APPROVED', header, body: { text: 'Olá' }, footer: null, buttons: [] })
    mocks.listSendableCompany.mockResolvedValue({ registrationId: 'n1', templates: [tpl('b_texto'), tpl('a_texto')], numero: '+55', isGlobalWaba: false, lastSyncedAt: null, syncError: null })
    const list = await actual.listSendableTemplates(companyCtx(['vendedor']))
    expect(list.registrationId).toBe('n1')
    expect(list.templates.map((item) => item.name)).toEqual(['a_texto', 'b_texto'])
  })

  it('empresa sem número: nenhum template é conferido para envio (409 "não configurado")', async () => {
    const actual = await vi.importActual<typeof import('@/features/conversations/services/template-service')>('@/features/conversations/services/template-service')
    await expect(actual.findSendableTemplate(companyCtx(['vendedor']), 't1')).rejects.toMatchObject({ status: 409, code: 'WHATSAPP_NOT_CONFIGURED' })
  })
})
