import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  conversation: null as Record<string, unknown> | null,
  contact: null as Record<string, unknown> | null,
  messageCreate: vi.fn(),
  messageFindOne: vi.fn(),
  messageFindOneAndUpdate: vi.fn(),
  messageFindById: vi.fn(),
  messageUpdateOne: vi.fn(),
  sendOutbound: vi.fn(),
  getFileUrl: vi.fn(),
  getUploadUrl: vi.fn(),
  publish: vi.fn(),
  uploadFile: vi.fn(),
  loadCompanyNumber: vi.fn(),
  downloadMetaMedia: vi.fn(),
}))

const chain = (value: unknown) => {
  const query = { select: () => query, sort: () => query, limit: () => query, lean: () => Promise.resolve(typeof value === 'function' ? (value as () => unknown)() : value) }
  return query
}

vi.mock('@/lib/db/models/WhatsAppWebInstance', async () => (await import('../../helpers/whatsapp-web')).noWebInstancesMock())
vi.mock('@/features/whatsapp/costs/spend-guard', () => ({ assertSpendAllows: vi.fn(async () => undefined), checkSpendGuard: vi.fn(async () => ({ allowed: true })) }))
vi.mock('@/features/clients/services/client-contact', () => ({ touchClientContact: vi.fn(async () => undefined) }))
vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), warn: vi.fn() }) }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/storage/s3', () => ({ getFileUrl: mocks.getFileUrl, getUploadUrl: mocks.getUploadUrl, uploadFile: mocks.uploadFile }))
vi.mock('@/features/whatsapp/numbers/credentials', () => ({ loadNumber: mocks.loadCompanyNumber, findCompanyNumberDoc: async () => null }))
// Número da conversa ativo (ZC-37): o bloqueio por número tem teste próprio em conversations.test.ts.
vi.mock('@/features/conversations/services/conversation-number', () => ({ assertConversationNumberUsable: vi.fn(async () => undefined) }))
vi.mock('@/features/whatsapp/meta/media-download', () => ({ downloadMetaMedia: mocks.downloadMetaMedia }))
vi.mock('@/lib/integrations/debug', () => ({ integrationDebug: () => ({ warn: vi.fn(), error: vi.fn(), info: vi.fn() }) }))
vi.mock('@/features/users/services/user-display-names', () => ({ userDisplayNames: vi.fn(async () => new Map()) }))
vi.mock('@/features/whatsapp/outbound', () => ({ sendOutbound: mocks.sendOutbound, WHATSAPP_NOT_CONFIGURED: 'WHATSAPP_NOT_CONFIGURED' }))
vi.mock('@/features/conversations/services/conversation-events', () => ({
  publishConversationUpdated: vi.fn(),
  publishToConversation: mocks.publish,
  publishConversationOwnership: vi.fn(),
  recordConversationEvent: vi.fn(),
}))
vi.mock('@/lib/db/models/Conversation', () => ({
  Conversation: {
    findOne: () => chain(() => mocks.conversation),
    findById: () => chain(() => mocks.conversation),
    updateOne: vi.fn(),
  },
}))
vi.mock('@/lib/db/models/Contact', () => ({ Contact: { findOne: () => chain(() => mocks.contact) } }))
vi.mock('@/lib/db/models/Client', () => ({ Client: { exists: vi.fn(async () => null), findOne: () => chain(null) } }))
vi.mock('@/lib/db/models/Message', () => ({
  Message: {
    create: mocks.messageCreate,
    updateOne: mocks.messageUpdateOne,
    find: () => chain([]),
    findById: () => chain(() => mocks.messageFindById()),
    findOne: (...a: unknown[]) => chain(() => mocks.messageFindOne(...a)),
    findOneAndUpdate: (...a: unknown[]) => chain(() => mocks.messageFindOneAndUpdate(...a)),
  },
}))

import { payloadFor, reactToMessage, sendMessage } from '@/features/conversations/services/send-service'
import { createMessageUploadUrl, downloadInboundMedia, resolveMessageMediaUrl } from '@/features/conversations/services/message-media-service'
import { GET as mediaRoute } from '@/app/api/[slug]/conversations/[id]/messages/[messageId]/media/route'
import { AuthorizationError } from '@/lib/auth/errors'
import { companyCtx, IDS } from '../../helpers/auth'

const CONV = 'c0000000000000000000000c'
const MSG = 'e0000000000000000000000e'
const PREFIX = `companies/${IDS.companyA}/conversations/${CONV}/`
const base = { companyId: IDS.companyA, conversationId: CONV }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.conversation = { _id: CONV, companyId: IDS.companyA, contactId: 'ct1', clientId: 'cl1', filialId: IDS.branch1, responsavelId: IDS.user, janelaExpiraEm: new Date(Date.now() + 3_600_000), naoLidas: [], whatsappNumberId: 'abababababababababababab' }
  mocks.contact = { _id: 'ct1', companyId: IDS.companyA, clientId: 'cl1', celular: '5541999990000', optOutEm: null }
  mocks.getFileUrl.mockResolvedValue('https://storage/assinada')
  mocks.getUploadUrl.mockResolvedValue('https://storage/put')
  mocks.messageCreate.mockImplementation(async (doc: Record<string, unknown>) => ({ toObject: () => ({ ...doc, _id: MSG }) }))
  mocks.messageFindOneAndUpdate.mockImplementation((_f: unknown, update: { $set: Record<string, unknown> }) => ({ _id: MSG, direcao: 'saida', autor: 'usuario', tipo: 'media', conteudo: {}, enviadaEm: new Date(), ...update.$set }))
})

describe('payload de envio a partir da mensagem gravada', () => {
  it('arquivo vira URL assinada nova (também no reenvio); citação vira replyToMessageId', async () => {
    const payload = await payloadFor({ ...base, tipo: 'media', conteudo: { midia: { mediaType: 'document', mimeType: 'application/pdf', fileName: 'p.pdf', storageKey: `${PREFIX}p.pdf`, caption: 'Proposta' }, citacao: { canalMessageId: 'wamid.Q' } } } as never)
    expect(payload).toEqual({ type: 'media', mediaType: 'document', mimeType: 'application/pdf', referenceUrl: 'https://storage/assinada', fileName: 'p.pdf', caption: 'Proposta', replyToMessageId: 'wamid.Q' })
    expect(mocks.getFileUrl).toHaveBeenCalledWith(`${PREFIX}p.pdf`)
  })

  it('arquivo de outra empresa nunca é repassado', async () => {
    await expect(payloadFor({ ...base, tipo: 'media', conteudo: { midia: { mediaType: 'image', storageKey: 'companies/bbbbbbbbbbbbbbbbbbbbbbbb/x.png' } } } as never)).rejects.toMatchObject({ status: 404 })
  })

  it('localização, contato (com waId), lista com seções, link e texto com prévia de link', async () => {
    expect(await payloadFor({ ...base, tipo: 'location', conteudo: { localizacao: { latitude: -25, longitude: -49, name: 'Filial' } } } as never)).toEqual({ type: 'location', latitude: -25, longitude: -49, name: 'Filial' })
    const contacts = await payloadFor({ ...base, tipo: 'contacts', conteudo: { contatos: [{ nome: 'Ana Souza', telefones: [{ phone: '+5541999990000', waId: '5541999990000' }], empresa: 'Zaturno' }] } } as never)
    expect(contacts).toEqual({ type: 'contacts', contacts: [{ name: { formattedName: 'Ana Souza', firstName: 'Ana', lastName: 'Souza' }, phones: [{ phone: '+5541999990000', waId: '5541999990000' }], organization: { company: 'Zaturno' } }] })
    const list = await payloadFor({ ...base, tipo: 'interactive_list', conteudo: { texto: 'Escolha', cabecalho: 'Atendimento', lista: { buttonText: 'Ver', sections: [{ title: 'A', rows: [{ id: 'x', title: 'X' }] }] } } } as never)
    expect(list).toEqual({ type: 'interactive_list', body: 'Escolha', buttonText: 'Ver', sections: [{ title: 'A', rows: [{ id: 'x', title: 'X' }] }], header: { type: 'text', text: 'Atendimento' } })
    expect(await payloadFor({ ...base, tipo: 'interactive_cta_url', conteudo: { texto: 'Veja', link: { buttonText: 'Abrir', url: 'https://x.com' } } } as never)).toMatchObject({ type: 'interactive_cta_url', url: 'https://x.com' })
    expect(await payloadFor({ ...base, tipo: 'text', conteudo: { texto: 'Veja https://example.com' } } as never)).toEqual({ type: 'text', text: 'Veja https://example.com', previewUrl: true })
  })
})

describe('envio de anexo e reação', () => {
  it('anexo: valida no servidor e grava o arquivo disponível; telefone do contato ganha waId', async () => {
    mocks.sendOutbound.mockResolvedValue({ status: 'sent', providerMessageId: 'wamid.X' })
    await sendMessage(companyCtx(['vendedor']), CONV, { tipo: 'media', storageKey: `${PREFIX}a.png`, mediaType: 'image', mimeType: 'image/png', fileName: 'a.png', fileSize: 1000, legenda: 'oi' })
    expect(mocks.messageCreate.mock.calls[0]![0]).toMatchObject({ tipo: 'media', conteudo: { midia: { status: 'disponivel', caption: 'oi', storageKey: `${PREFIX}a.png` } } })
    expect(mocks.sendOutbound.mock.calls[0]![0].payload).toMatchObject({ type: 'media', mediaType: 'image', referenceUrl: 'https://storage/assinada', caption: 'oi' })

    vi.clearAllMocks()
    mocks.messageCreate.mockImplementation(async (doc: Record<string, unknown>) => ({ toObject: () => ({ ...doc, _id: MSG }) }))
    mocks.sendOutbound.mockResolvedValue({ status: 'sent', providerMessageId: 'wamid.Y' })
    await sendMessage(companyCtx(['vendedor']), CONV, { tipo: 'contacts', contatos: [{ nome: 'Ana', telefones: [{ phone: '41 99999-0000' }] }] })
    expect(mocks.messageCreate.mock.calls[0]![0].conteudo.contatos[0].telefones[0]).toEqual({ phone: '+5541999990000', waId: '5541999990000' })
  })

  it('anexo recusado (HEIC) e chave de outra conversa não chegam ao canal', async () => {
    await expect(sendMessage(companyCtx(['vendedor']), CONV, { tipo: 'media', storageKey: `${PREFIX}a.heic`, mediaType: 'image', mimeType: 'image/heic', fileName: 'a.heic', fileSize: 10 })).rejects.toMatchObject({ status: 422 })
    await expect(sendMessage(companyCtx(['vendedor']), CONV, { tipo: 'media', storageKey: 'companies/x/conversations/y/a.png', mediaType: 'image', mimeType: 'image/png', fileName: 'a.png', fileSize: 10 })).rejects.toMatchObject({ status: 404 })
    expect(mocks.sendOutbound).not.toHaveBeenCalled()
  })

  it('citação: resolve o wamid na MESMA conversa; mensagem sem wamid não pode ser citada', async () => {
    mocks.sendOutbound.mockResolvedValue({ status: 'sent', providerMessageId: 'wamid.X' })
    mocks.messageFindOne.mockReturnValueOnce({ canalMessageId: 'wamid.ORIG' })
    await sendMessage(companyCtx(['vendedor']), CONV, { tipo: 'text', texto: 'Sim', responderA: 'a0000000000000000000000a' })
    expect(mocks.messageFindOne.mock.calls[0]![0]).toMatchObject({ companyId: IDS.companyA, conversationId: CONV })
    expect(mocks.sendOutbound.mock.calls[0]![0].payload).toEqual({ type: 'text', text: 'Sim', replyToMessageId: 'wamid.ORIG' })
    mocks.messageFindOne.mockReturnValueOnce({ canalMessageId: null })
    await expect(sendMessage(companyCtx(['vendedor']), CONV, { tipo: 'text', texto: 'x', responderA: 'a0000000000000000000000a' })).rejects.toMatchObject({ code: 'QUOTE_UNAVAILABLE' })
  })

  it('reação troca a do atendente; janela fechada bloqueia (mesmos guardas do texto)', async () => {
    mocks.messageFindOne.mockReturnValue({ _id: MSG, tipo: 'text', conteudo: { texto: 'Oi' }, canalMessageId: 'wamid.T' })
    mocks.messageFindById.mockReturnValue({ _id: MSG, direcao: 'entrada', autor: 'cliente', tipo: 'text', conteudo: {}, reacoes: [{ autor: 'usuario', userId: IDS.user, emoji: '👍' }], enviadaEm: new Date() })
    mocks.sendOutbound.mockResolvedValue({ status: 'sent', providerMessageId: null })
    const dto = await reactToMessage(companyCtx(['vendedor']), CONV, MSG, '👍')
    expect(mocks.sendOutbound.mock.calls[0]![0].payload).toEqual({ type: 'reaction', targetMessageId: 'wamid.T', emoji: '👍' })
    expect(mocks.sendOutbound.mock.calls[0]![0].origem).toBe('manual')
    expect(mocks.messageUpdateOne.mock.calls[0]![1]).toMatchObject({ $pull: { reacoes: { autor: 'usuario' } } })
    expect(dto.reacoes).toEqual([{ autor: 'usuario', userId: IDS.user, autorNome: null, emoji: '👍' }])

    mocks.conversation = { ...mocks.conversation!, janelaExpiraEm: new Date(Date.now() - 1000) }
    vi.clearAllMocks()
    await expect(reactToMessage(companyCtx(['vendedor']), CONV, MSG, '❤️')).rejects.toMatchObject({ status: 409, code: 'BLOCKED_JANELA_EXPIRADA' })
    expect(mocks.sendOutbound).not.toHaveBeenCalled()
  })
})

describe('arquivos recebidos pela Meta', () => {
  const inbound = { _id: MSG, ...base, direcao: 'entrada', canalMessageId: 'wamid.IN', conteudo: { midia: { mediaType: 'image', mimeType: 'image/jpeg', referenceHandle: 'h', status: 'pendente' } } }
  const NUMBER = { id: 'n1', companyId: 'c1', wabaId: 'w1', phoneNumberId: 'p1', appId: 'a1', accessToken: 'tok', appSecret: 's', situacao: 'conectada', displayPhoneNumber: null }

  it('baixa da Meta com o token do número, grava no storage sob o prefixo da conversa e marca disponível', async () => {
    mocks.loadCompanyNumber.mockResolvedValue(NUMBER)
    mocks.downloadMetaMedia.mockResolvedValue({ ok: true, data: Buffer.from('img'), mimeType: 'image/jpeg', sha256: 'abc', fileSize: 3 })
    mocks.messageFindOneAndUpdate.mockImplementation((_f: unknown, update: { $set: Record<string, unknown> }) => ({ ...inbound, conteudo: { midia: { ...inbound.conteudo.midia, status: update.$set['conteudo.midia.status'], storageKey: update.$set['conteudo.midia.storageKey'] } } }))
    const result = await downloadInboundMedia(inbound as never)
    expect(mocks.downloadMetaMedia).toHaveBeenCalledWith(NUMBER, 'h')
    // ZC-37: o token é o do número DA CONVERSA, filtrado pela empresa da mensagem.
    expect(mocks.loadCompanyNumber).toHaveBeenCalledWith(String(inbound.companyId), String(mocks.conversation!.whatsappNumberId))
    const [key] = mocks.uploadFile.mock.calls[0]!
    expect(String(key).startsWith(PREFIX)).toBe(true)
    expect(result.conteudo?.midia?.status).toBe('disponivel')
  })

  it('mídia expirada na Meta (30 dias) fica "expirada"; empresa sem número fica "falha"; nada vai ao storage', async () => {
    mocks.messageFindOneAndUpdate.mockImplementation((_f: unknown, update: { $set: Record<string, unknown> }) => ({ ...inbound, conteudo: { midia: { ...inbound.conteudo.midia, status: update.$set['conteudo.midia.status'] } } }))
    mocks.loadCompanyNumber.mockResolvedValue(NUMBER)
    mocks.downloadMetaMedia.mockResolvedValue({ ok: false, gone: true, reason: 'expirou' })
    expect((await downloadInboundMedia(inbound as never)).conteudo?.midia?.status).toBe('expirada')
    mocks.loadCompanyNumber.mockResolvedValue(null)
    expect((await downloadInboundMedia(inbound as never)).conteudo?.midia?.status).toBe('falha')
    expect(mocks.uploadFile).not.toHaveBeenCalled()
  })

  it('ZC-51: mídia enviada pelo celular (eco da Meta) é baixada ao abrir; mídia enviada pelo CRM nunca vai à Meta', async () => {
    const echo = { ...inbound, direcao: 'saida', autor: 'usuario', enviadaPeloCelular: true, canalMessageId: 'wamid.ECHO' }
    mocks.loadCompanyNumber.mockResolvedValue(NUMBER)
    mocks.downloadMetaMedia.mockResolvedValue({ ok: true, data: Buffer.from('pdf'), mimeType: 'application/pdf', fileSize: 3 })
    mocks.messageFindOne.mockReturnValue(echo)
    mocks.messageFindOneAndUpdate.mockImplementation((_f: unknown, update: { $set: Record<string, unknown> }) => ({ ...echo, conteudo: { midia: { ...echo.conteudo.midia, status: update.$set['conteudo.midia.status'], storageKey: update.$set['conteudo.midia.storageKey'] } } }))
    expect(await resolveMessageMediaUrl(companyCtx(['vendedor']), CONV, MSG)).toBe('https://storage/assinada')
    expect(mocks.downloadMetaMedia).toHaveBeenCalledWith(NUMBER, 'h')
    vi.clearAllMocks()
    const fromCrm = { ...echo, enviadaPeloCelular: false }
    expect(await downloadInboundMedia(fromCrm as never)).toBe(fromCrm)
    expect(mocks.downloadMetaMedia).not.toHaveBeenCalled()
  })

  it('abrir mídia recebida que não pôde ser baixada responde 404 MEDIA_UNAVAILABLE; disponível vira URL assinada', async () => {
    mocks.loadCompanyNumber.mockResolvedValue(null)
    mocks.messageFindOne.mockReturnValue(inbound)
    mocks.messageFindOneAndUpdate.mockImplementation(() => ({ ...inbound, conteudo: { midia: { ...inbound.conteudo.midia, status: 'falha' } } }))
    await expect(resolveMessageMediaUrl(companyCtx(['vendedor']), CONV, MSG)).rejects.toMatchObject({ status: 404, code: 'MEDIA_UNAVAILABLE' })
    mocks.messageFindOne.mockReturnValue({ ...inbound, conteudo: { midia: { ...inbound.conteudo.midia, status: 'disponivel', storageKey: `${PREFIX}in.jpg` } } })
    expect(await resolveMessageMediaUrl(companyCtx(['vendedor']), CONV, MSG)).toBe('https://storage/assinada')
  })

  it('rota de mídia: slug inexistente/sem acesso → 404; com acesso → 302 para a URL assinada', async () => {
    const params = { params: Promise.resolve({ slug: 'acme', id: CONV, messageId: MSG }) }
    mocks.requireCompany.mockRejectedValueOnce(new AuthorizationError(404))
    expect((await mediaRoute(new NextRequest('http://x/media'), params)).status).toBe(404)
    mocks.requireCompany.mockResolvedValueOnce(companyCtx(['vendedor']))
    mocks.messageFindOne.mockReturnValue({ ...inbound, direcao: 'saida', conteudo: { midia: { mediaType: 'image', storageKey: `${PREFIX}a.png`, status: 'disponivel' } } })
    const response = await mediaRoute(new NextRequest('http://x/media'), params)
    expect(response.status).toBe(302)
    expect(response.headers.get('location')).toBe('https://storage/assinada')
  })

  it('URL de upload do anexo: arquivo inválido é recusado antes de assinar', async () => {
    await expect(createMessageUploadUrl(companyCtx(['vendedor']), CONV, { fileName: 'x.exe', mimeType: 'application/x-msdownload', fileSize: 10 })).rejects.toMatchObject({ status: 422 })
    expect(mocks.getUploadUrl).not.toHaveBeenCalled()
    const ok = await createMessageUploadUrl(companyCtx(['vendedor']), CONV, { fileName: 'Foto 1.jpg', mimeType: 'image/jpeg', fileSize: 10 })
    expect(ok.storageKey.startsWith(PREFIX)).toBe(true)
    expect(ok).toMatchObject({ mediaType: 'image', mimeType: 'image/jpeg', uploadUrl: 'https://storage/put' })
  })
})
