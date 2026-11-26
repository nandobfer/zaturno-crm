import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Types } from 'mongoose'

/**
 * WhatsApp Web (ZC-47): recebimento pelo webhook da instância. Mensagem do cliente segue o MESMO fluxo da Meta
 * (`deliverInbound`, conversa por empresa + contato + número); mensagem `fromMe` desconhecida vira "Enviada pelo
 * celular" e aplica a regra R4 da instância; eco do próprio envio do CRM é ignorado; evento repetido é descartado.
 */

const mocks = vi.hoisted(() => ({
  seen: new Set<string>(),
  messageExists: false,
  attemptExists: false,
  created: [] as Array<Record<string, unknown>>,
  deliver: vi.fn(),
  route: vi.fn(),
  onPhoneReply: vi.fn(),
  patch: vi.fn(),
  applyStatus: vi.fn(),
  conversationUpdate: vi.fn(),
}))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }) }))
vi.mock('@/features/whatsapp/evolution/constants', async (importOriginal) => ({ ...(await importOriginal<object>()), FROM_ME_SETTLE_MS: 0 }))
vi.mock('@/lib/db/models/Company', () => ({ Company: { exists: async () => ({ _id: 'x' }) } }))
vi.mock('@/lib/db/models/WhatsAppWebInstance', () => ({
  WhatsAppWebInstance: { findById: () => ({ select: () => ({ lean: async () => null }), lean: async () => null }) },
  WhatsAppWebSeenEvent: {
    create: async ({ _id }: { _id: string }) => {
      if (mocks.seen.has(_id)) throw Object.assign(new Error('dup'), { code: 11000 })
      mocks.seen.add(_id)
    },
    deleteOne: async ({ _id }: { _id: string }) => {
      mocks.seen.delete(_id)
    },
  },
}))
vi.mock('@/lib/db/models/Message', () => ({
  Message: {
    exists: async () => (mocks.messageExists ? { _id: 'm' } : null),
    create: async (doc: Record<string, unknown>) => (mocks.created.push(doc), { toObject: () => ({ _id: new Types.ObjectId(), ...doc }) }),
  },
}))
vi.mock('@/lib/db/models/WhatsAppSendAttempt', () => ({ WhatsAppSendAttempt: { exists: async () => (mocks.attemptExists ? { _id: 'a' } : null) } }))
vi.mock('@/lib/db/models/Conversation', () => ({
  Conversation: { updateOne: mocks.conversationUpdate, findById: () => ({ lean: async () => ({ _id: 'conv1', companyId: 'c' }) }) },
}))
vi.mock('@/features/whatsapp/inbound/inbound-service', () => ({ deliverInbound: mocks.deliver }))
vi.mock('@/features/whatsapp/inbound/routing', () => ({ routeInboundInCompany: mocks.route }))
vi.mock('@/features/sales-agent/services/session-service', () => ({ onPhoneReply: mocks.onPhoneReply }))
vi.mock('@/features/conversations/services/conversation-events', () => ({ publishToConversation: vi.fn(), publishConversationUpdated: vi.fn() }))
vi.mock('@/features/whatsapp/evolution/server/instances', () => ({ applyConnectionUpdate: vi.fn(), patchInstance: mocks.patch, publishInstance: vi.fn() }))
vi.mock('@/features/whatsapp/evolution/read-receipt', () => ({ markWebMessageRead: vi.fn() }))
vi.mock('@/features/whatsapp/status/message-status-service', () => ({ applyMessageStatus: mocks.applyStatus }))

import { processWhatsAppWebEvent } from '@/features/whatsapp/evolution/server/webhook'

const COMPANY = new Types.ObjectId()
const INSTANCE = {
  _id: new Types.ObjectId(),
  companyId: COMPANY,
  evolutionName: 'zt_x',
  ativo: true,
  removidaEm: null,
  state: 'open',
  confirmacaoLeitura: 'nao_enviar',
  digitando: false,
  criaLeads: true,
  respostaCelular: { modo: 'pausar_tempo', minutos: 15 },
} as never

const upsert = (id: string, over: Record<string, unknown> = {}) => ({
  event: 'messages.upsert',
  instance: 'zt_x',
  data: { key: { id, remoteJid: '5531999990000@s.whatsapp.net', fromMe: false }, message: { conversation: 'Oi, quero preço' }, messageTimestamp: 1_764_000_000, pushName: 'Ana', ...over },
})

beforeEach(() => {
  vi.clearAllMocks()
  mocks.seen.clear()
  mocks.created = []
  mocks.messageExists = false
  mocks.attemptExists = false
  mocks.deliver.mockResolvedValue('processada')
  mocks.route.mockResolvedValue({ conversation: { _id: 'conv1' } })
  mocks.applyStatus.mockResolvedValue('updated')
})

describe('webhook do WhatsApp Web — mensagens', () => {
  it('mensagem do cliente vai ao mesmo fluxo da Meta, no número da instância e sem janela; repetida é descartada', async () => {
    await processWhatsAppWebEvent(INSTANCE, upsert('A1') as never)
    expect(mocks.deliver).toHaveBeenCalledTimes(1)
    const [target, from, inbound] = mocks.deliver.mock.calls[0]!
    expect(target).toMatchObject({ companyId: COMPANY, numberId: (INSTANCE as { _id: unknown })._id, canal: 'web', criaLeads: true })
    expect(from).toEqual({ from: '5531999990000', displayName: 'Ana' })
    expect(inbound).toMatchObject({ channelMessageId: 'A1', tipo: 'text', conteudo: { texto: 'Oi, quero preço' } })
    await processWhatsAppWebEvent(INSTANCE, upsert('A1') as never)
    expect(mocks.deliver).toHaveBeenCalledTimes(1)
  })

  it('criação de leads desligada na instância vai no alvo (decisão do dono: configurável)', async () => {
    await processWhatsAppWebEvent({ ...(INSTANCE as object), criaLeads: false } as never, upsert('L1') as never)
    expect(mocks.deliver.mock.calls[0]![0]).toMatchObject({ criaLeads: false })
  })

  it('grupo e instância desativada: nada entra no Atendimento', async () => {
    await processWhatsAppWebEvent(INSTANCE, upsert('G1', { key: { id: 'G1', remoteJid: '1203@g.us', fromMe: false } }) as never)
    await processWhatsAppWebEvent({ ...(INSTANCE as object), ativo: false } as never, upsert('D1') as never)
    expect(mocks.deliver).not.toHaveBeenCalled()
    expect(mocks.patch).toHaveBeenLastCalledWith((INSTANCE as { _id: unknown })._id, { lastEvent: expect.objectContaining({ message: 'Mensagens descartadas: instância desativada' }) })
  })

  it('fromMe desconhecida vira "Enviada pelo celular" e aplica a regra R4 da instância', async () => {
    await processWhatsAppWebEvent(INSTANCE, upsert('P1', { key: { id: 'P1', remoteJid: '5531999990000@s.whatsapp.net', fromMe: true }, message: { conversation: 'Já te ligo' } }) as never)
    expect(mocks.deliver).not.toHaveBeenCalled()
    expect(mocks.created).toEqual([expect.objectContaining({ direcao: 'saida', autor: 'usuario', userId: null, enviadaPeloCelular: true, status: 'enviada', canalMessageId: 'P1', conteudo: { texto: 'Já te ligo' } })])
    expect(mocks.onPhoneReply).toHaveBeenCalledWith(String(COMPANY), 'conv1', { modo: 'pausar_tempo', minutos: 15 })
  })

  it('ZC-51: instância sem regra salva entrega o padrão ao serviço do agente (que decide se o switch da empresa a substitui), depois de gravar a mensagem', async () => {
    mocks.onPhoneReply.mockImplementationOnce(async () => expect(mocks.created).toHaveLength(1))
    await processWhatsAppWebEvent({ ...(INSTANCE as object), respostaCelular: undefined } as never, upsert('Z1', { key: { id: 'Z1', remoteJid: '5531999990000@s.whatsapp.net', fromMe: true }, message: { conversation: 'Pode deixar' } }) as never)
    expect(mocks.onPhoneReply).toHaveBeenCalledTimes(1)
    expect(mocks.onPhoneReply).toHaveBeenCalledWith(String(COMPANY), 'conv1', { modo: 'passar_vendedor', minutos: 30 })
  })

  it('reação enviada pelo celular não conta como resposta humana', async () => {
    await processWhatsAppWebEvent(INSTANCE, upsert('R1', { key: { id: 'R1', remoteJid: '5531999990000@s.whatsapp.net', fromMe: true }, message: { reactionMessage: { key: { id: 'X' }, text: '👍' } } }) as never)
    expect(mocks.onPhoneReply).not.toHaveBeenCalled()
  })

  it('eco de envio do CRM (id já conhecido na mensagem ou na tentativa) é ignorado, sem regra R4', async () => {
    mocks.messageExists = true
    await processWhatsAppWebEvent(INSTANCE, upsert('E1', { key: { id: 'E1', remoteJid: '5531999990000@s.whatsapp.net', fromMe: true } }) as never)
    mocks.messageExists = false
    mocks.attemptExists = true
    await processWhatsAppWebEvent(INSTANCE, upsert('E2', { key: { id: 'E2', remoteJid: '5531999990000@s.whatsapp.net', fromMe: true } }) as never)
    expect(mocks.created).toEqual([])
    expect(mocks.onPhoneReply).not.toHaveBeenCalled()
  })

  it('falha ao entregar libera a marca de vista: o reenvio da mesma mensagem é processado', async () => {
    mocks.deliver.mockRejectedValueOnce(new Error('banco fora'))
    await processWhatsAppWebEvent(INSTANCE, upsert('F1') as never)
    expect(mocks.patch).toHaveBeenLastCalledWith((INSTANCE as { _id: unknown })._id, { lastEvent: expect.objectContaining({ ok: false }) })
    expect(mocks.seen.size).toBe(0)
    await processWhatsAppWebEvent(INSTANCE, upsert('F1') as never)
    expect(mocks.deliver).toHaveBeenCalledTimes(2)
  })

  it('MESSAGES_UPDATE: entregue e lida avançam pelo mesmo núcleo da Meta', async () => {
    await processWhatsAppWebEvent(INSTANCE, { event: 'messages.update', instance: 'zt_x', data: [{ keyId: 'S1', fromMe: true, status: 'DELIVERY_ACK' }, { keyId: 'S2', fromMe: true, status: 'READ' }] } as never)
    expect(mocks.applyStatus.mock.calls).toEqual([
      [COMPANY, 'S1', 'entregue'],
      [COMPANY, 'S2', 'lida'],
    ])
  })
})
