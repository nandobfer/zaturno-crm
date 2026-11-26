import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Types } from 'mongoose'

/**
 * "Sincronizar histórico" (ZC-47): rodar duas vezes não duplica; não cria lead, não aciona o agente nem notifica (não
 * passa pelo recebimento ao vivo); grupos ficam de fora; a fatia seguinte retoma pelo cursor.
 */

const mocks = vi.hoisted(() => ({
  messages: new Map<string, Record<string, unknown>>(),
  convUpdates: [] as unknown[],
  jobUpdates: [] as unknown[],
  job: null as Record<string, unknown> | null,
  instance: null as Record<string, unknown> | null,
  findChats: vi.fn(),
  findMessages: vi.fn(),
  route: vi.fn(),
  deliver: vi.fn(),
  running: null as Record<string, unknown> | null,
  createJob: vi.fn(),
  loadInstance: vi.fn(),
}))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: vi.fn() }))
vi.mock('@/lib/after-response', () => ({ runAfterResponse: vi.fn() }))
vi.mock('@/lib/db/models/Message', () => ({
  Message: {
    exists: async (filter: { canalMessageId: string }) => (mocks.messages.has(filter.canalMessageId) ? { _id: 'm' } : null),
    create: async (doc: Record<string, unknown>) => {
      mocks.messages.set(String(doc.canalMessageId), doc)
      return { toObject: () => ({ _id: new Types.ObjectId(), ...doc }) }
    },
  },
}))
vi.mock('@/lib/db/models/Conversation', () => ({ Conversation: { updateOne: async (...args: unknown[]) => (mocks.convUpdates.push(args), { modifiedCount: 1 }) } }))
vi.mock('@/lib/db/models/WhatsAppWebInstance', () => ({
  WhatsAppWebInstance: { findOne: () => ({ lean: async () => mocks.instance }) },
  HISTORY_SYNC_ACTIVE_STATUSES: ['pendente', 'executando'],
  WhatsAppWebHistorySync: {
    findOne: () => ({ lean: async () => mocks.running }),
    create: mocks.createJob,
    findOneAndUpdate: () => ({ lean: async () => mocks.job }),
    updateOne: async (filter: unknown, update: { $set?: Record<string, unknown>; $inc?: Record<string, number> }) => {
      mocks.jobUpdates.push(update)
      if (mocks.job && update.$set?.chats) mocks.job.chats = update.$set.chats
      return { modifiedCount: 1, matchedCount: 1 }
    },
  },
}))
vi.mock('@/features/whatsapp/evolution/server/client', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  evolution: { findChats: mocks.findChats, findMessages: mocks.findMessages },
}))
vi.mock('@/features/whatsapp/evolution/server/instances', () => ({ loadInstance: mocks.loadInstance, publishInstance: vi.fn() }))
vi.mock('@/features/whatsapp/inbound/routing', () => ({ routeInboundInCompany: mocks.route }))
vi.mock('@/features/whatsapp/inbound/inbound-service', () => ({ deliverInbound: mocks.deliver }))

import { importHistoryMessage, runHistorySlice, startHistorySync } from '@/features/whatsapp/evolution/server/history-sync'

const COMPANY = new Types.ObjectId()
const INSTANCE_ID = new Types.ObjectId()
const raw = (id: string, jid: string, fromMe = false) => ({ key: { id, remoteJid: jid, fromMe }, message: { conversation: `texto ${id}` }, messageTimestamp: 1_764_000_000, pushName: 'Ana' })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.messages.clear()
  mocks.convUpdates = []
  mocks.jobUpdates = []
  mocks.instance = { _id: INSTANCE_ID, companyId: COMPANY, evolutionName: 'zt_x', ativo: true, removidaEm: null, state: 'open' }
  mocks.job = { _id: new Types.ObjectId(), companyId: COMPANY, instanceId: INSTANCE_ID, status: 'executando', chats: [], cursor: { chat: 0, page: 1 }, conversas: 0, mensagens: 0 }
  mocks.route.mockResolvedValue({ conversation: { _id: new Types.ObjectId() } })
})

describe('sincronizar histórico', () => {
  it('rodar duas vezes não duplica; mensagem do celular entra como enviada pelo celular', async () => {
    const instance = mocks.instance as never
    expect((await importHistoryMessage(instance, raw('H1', '5531999990000@s.whatsapp.net') as never)).nova).toBe(true)
    expect((await importHistoryMessage(instance, raw('H1', '5531999990000@s.whatsapp.net') as never)).nova).toBe(false)
    await importHistoryMessage(instance, raw('H2', '5531999990000@s.whatsapp.net', true) as never)
    expect(mocks.messages.size).toBe(2)
    expect(mocks.messages.get('H1')).toMatchObject({ direcao: 'entrada', autor: 'cliente', status: 'recebida' })
    expect(mocks.messages.get('H2')).toMatchObject({ direcao: 'saida', enviadaPeloCelular: true, status: 'enviada' })
  })

  it('não cria lead, não aciona o agente nem soma não lidas: não passa pelo recebimento ao vivo', async () => {
    await importHistoryMessage(mocks.instance as never, raw('H3', '5531999990000@s.whatsapp.net') as never)
    expect(mocks.deliver).not.toHaveBeenCalled()
    expect(JSON.stringify(mocks.convUpdates)).not.toMatch(/naoLidas|agente|leadId/)
  })

  it('primeira fatia lista as conversas (sem grupos) e importa tudo; retomada começa pelo cursor', async () => {
    mocks.findChats.mockResolvedValue([{ remoteJid: '5531999990000@s.whatsapp.net' }, { remoteJid: '1203@g.us' }, { remoteJid: '5531988887777@s.whatsapp.net' }])
    mocks.findMessages.mockImplementation(async (_name: string, { remoteJid }: { remoteJid: string }) => ({ records: [raw(`${remoteJid}-1`, remoteJid)], pages: 1 }))
    expect(await runHistorySlice(mocks.job!._id as Types.ObjectId)).toBe('concluida')
    expect(mocks.findMessages.mock.calls.map((call) => call[1].remoteJid)).toEqual(['5531999990000@s.whatsapp.net', '5531988887777@s.whatsapp.net'])
    expect(mocks.jobUpdates).toContainEqual(expect.objectContaining({ $set: expect.objectContaining({ status: 'concluida' }) }))

    mocks.findMessages.mockClear()
    mocks.job = { ...mocks.job!, status: 'executando', chats: ['5531999990000@s.whatsapp.net', '5531988887777@s.whatsapp.net'], cursor: { chat: 1, page: 1 } }
    expect(await runHistorySlice(mocks.job._id as Types.ObjectId)).toBe('concluida')
    expect(mocks.findMessages.mock.calls.map((call) => call[1].remoteJid)).toEqual(['5531988887777@s.whatsapp.net'])
    expect(mocks.findChats).toHaveBeenCalledTimes(1)
  })

  it('dois pedidos simultâneos: o índice único barra a segunda tarefa e ela devolve a que já está em andamento', async () => {
    mocks.loadInstance.mockResolvedValue(mocks.instance)
    const winner = { ...mocks.job!, status: 'pendente', createdAt: new Date(), finishedAt: null, erro: null }
    // A primeira leitura não vê nada (corrida); a criação bate no índice; a releitura acha a vencedora.
    mocks.running = null
    mocks.createJob.mockImplementation(async () => {
      mocks.running = winner
      throw Object.assign(new Error('E11000 duplicate key'), { code: 11000 })
    })
    const ctx = { companyId: String(COMPANY), can: () => true, auth: { userId: 'u1', authId: 'a1' } } as never
    const dto = await startHistorySync(ctx, String(INSTANCE_ID))
    expect(dto).toMatchObject({ id: String(winner._id), status: 'pendente' })
  })

  it('instância desconectada durante a sincronização: tarefa falha com o motivo', async () => {
    mocks.instance = { ...mocks.instance!, state: 'close' }
    expect(await runHistorySlice(mocks.job!._id as Types.ObjectId)).toBe('falhou')
    expect(mocks.findMessages).not.toHaveBeenCalled()
  })
})
