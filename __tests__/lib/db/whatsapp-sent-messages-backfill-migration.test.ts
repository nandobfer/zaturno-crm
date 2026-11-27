import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  markers: new Map<string, unknown>(),
  upserts: [] as Array<{ filter: Record<string, unknown>; update: { $setOnInsert: Record<string, unknown> } }>,
  bulkCalls: [] as Array<{ size: number; ordered: unknown }>,
  existing: new Set<string>(),
  companies: [] as string[],
  failing: new Set<string>(),
}))

vi.mock('mongoose', async (importOriginal) => {
  const actual = await importOriginal<typeof import('mongoose')>()
  const db = {
    collection: () => ({
      findOne: async ({ _id }: { _id: string }) => mocks.markers.get(_id) ?? null,
      updateOne: async ({ _id }: { _id: string }) => void mocks.markers.set(_id, { _id }),
    }),
  }
  return { ...actual, default: { ...actual.default, connection: { db } } }
})
vi.mock('@/lib/logger', () => ({ logger: { info: vi.fn(), error: vi.fn() }, loggerFor: () => ({ info: vi.fn(), error: vi.fn() }) }))
vi.mock('@/features/whatsapp/sent/record-sent', () => ({ templateCategoryByName: async () => 'UTILITY' }))

const lean = (rows: unknown[]) => ({ select: () => ({ lean: async () => rows }) })
// Fontes grandes são lidas por cursor (`find().select().lean().cursor()`), nunca carregadas de uma vez.
const cursor = (rows: unknown[]) => ({ select: () => ({ lean: () => ({ cursor: () => (async function* () { yield* rows })() }) }) })
const COMPANY = '6b01a5bb42b68c2b1c6ae9e1'
const OTHER = '6b0192bf56ff000c5dc35d64'
const NUMBER = '6b01bac7f38237c51e839560'
vi.mock('@/lib/db/models/WhatsAppNumber', () => ({
  WhatsAppNumber: { distinct: async () => mocks.companies, find: () => lean([{ _id: NUMBER, phoneNumberId: 'P1', wabaId: 'W1' }]) },
}))
vi.mock('@/lib/db/models/Campaign', () => ({
  Campaign: {
    find: ({ companyId }: { companyId: unknown }) => {
      if (mocks.failing.has(String(companyId))) throw new Error('falha de leitura')
      return lean([{ _id: 'c1', whatsappNumberId: NUMBER, template: { categoria: 'MARKETING' } }])
    },
  },
}))
vi.mock('@/lib/db/models/CampaignRecipient', () => ({
  CampaignRecipient: { find: () => cursor([{ campaignId: 'c1', providerMessageId: 'wamid.C1', status: 'lida', enviadoEm: new Date('2026-11-25T12:04:46.588Z'), cobranca: { categoria: 'MARKETING', cobravel: true } }]) },
}))
vi.mock('@/lib/db/models/Message', () => ({
  Message: {
    find: () => cursor([
      { canalMessageId: 'wamid.C1', whatsappNumberId: NUMBER, autor: 'sistema', campanhaId: 'c1', tipo: 'template', status: 'lida', enviadaEm: new Date('2026-11-25T12:04:46.588Z'), conteudo: { templateName: 't' } },
      { canalMessageId: 'wamid.T1', whatsappNumberId: NUMBER, autor: 'usuario', campanhaId: null, tipo: 'template', status: 'entregue', enviadaEm: new Date('2026-11-23T15:00:00.000Z'), conteudo: { templateName: 'u', language: 'pt_BR' } },
    ]),
  },
}))
vi.mock('@/lib/db/models/WhatsAppSendAttempt', () => ({
  WhatsAppSendAttempt: { find: () => cursor([{ phoneNumberId: 'P1', idempotencyKey: 'k1', payloadType: 'text', template: false, result: { providerMessageId: 'wamid.A1' }, updatedAt: new Date('2026-11-24T02:46:19.690Z') }]) },
}))
vi.mock('@/lib/db/models/WhatsAppSentMessage', () => ({
  WhatsAppSentMessage: {
    // Emula o upsert com `$setOnInsert` pelo índice único companyId + providerMessageId: o primeiro define o registro.
    bulkWrite: async (ops: Array<{ updateOne: { filter: Record<string, unknown>; update: { $setOnInsert: Record<string, unknown> }; upsert: boolean } }>, options: { ordered?: boolean }) => {
      mocks.bulkCalls.push({ size: ops.length, ordered: options.ordered })
      let upsertedCount = 0
      for (const { updateOne } of ops) {
        mocks.upserts.push({ filter: updateOne.filter, update: updateOne.update })
        const key = `${String(updateOne.filter.companyId)}:${String(updateOne.filter.providerMessageId)}`
        if (mocks.existing.has(key)) continue
        mocks.existing.add(key)
        upsertedCount += 1
      }
      return { upsertedCount }
    },
  },
}))

import { backfillSentMessages, planSentBackfill, startSentMessagesBackfill, whatsappSentMessagesBackfillMigration, type BackfillMessage } from '@/lib/db/migrations/whatsapp-sent-messages-backfill'

const numbers = [{ id: 'n1', phoneNumberId: 'P1', wabaId: 'W1' }]
const message = (over: Partial<BackfillMessage> = {}): BackfillMessage => ({ canalMessageId: 'wamid.M', whatsappNumberId: 'n1', autor: 'agente', campanhaId: null, tipo: 'text', status: 'entregue', enviadaEm: new Date('2026-11-24T12:00:00.000Z'), templateCategoria: null, ...over })

beforeEach(() => {
  mocks.markers.clear()
  mocks.upserts = []
  mocks.bulkCalls = []
  mocks.existing.clear()
  mocks.companies = [COMPANY]
  mocks.failing.clear()
})

describe('planSentBackfill (ZC-62)', () => {
  it('origem de cada fonte: campanha, Agente Atendente, atendimento manual, automático e tentativas', () => {
    const records = planSentBackfill({
      numbers,
      recipients: [],
      messages: [message({ canalMessageId: 'a' }), message({ canalMessageId: 'b', autor: 'usuario' }), message({ canalMessageId: 'c', autor: 'sistema' }), message({ canalMessageId: 'd', autor: 'sistema', campanhaId: 'c1' })],
      attempts: [
        { phoneNumberId: 'P1', idempotencyKey: 'campaign:x', payloadType: 'template', template: true, providerMessageId: 'e', em: new Date() },
        { phoneNumberId: 'P1', idempotencyKey: 'uuid', payloadType: 'text', template: false, providerMessageId: 'f', em: new Date() },
      ],
    })
    expect(Object.fromEntries(records.map((record) => [record.providerMessageId, record.origem]))).toEqual({ a: 'agente', b: 'manual', c: 'automatico', d: 'campanha', e: 'campanha', f: 'outros' })
    expect(records.find((record) => record.providerMessageId === 'f')).toMatchObject({ status: 'enviada', cobranca: null })
  })

  it('o mesmo wamid em várias fontes vira um registro só, com a cobrança do destinatário da campanha', () => {
    const records = planSentBackfill({
      numbers,
      recipients: [{ providerMessageId: 'w', status: 'entregue', enviadoEm: new Date('2026-11-25T12:04:47.146Z'), cobranca: { categoria: 'marketing', cobravel: true }, campaign: { whatsappNumberId: 'n1', categoria: 'MARKETING' } }],
      messages: [message({ canalMessageId: 'w', autor: 'sistema', campanhaId: 'c1', tipo: 'template' })],
      attempts: [{ phoneNumberId: 'P1', idempotencyKey: 'campaign:x', payloadType: 'template', template: true, providerMessageId: 'w', em: new Date() }],
    })
    expect(records).toEqual([expect.objectContaining({ providerMessageId: 'w', origem: 'campanha', template: true, templateCategoria: 'MARKETING', status: 'entregue', cobranca: { categoria: 'MARKETING', cobravel: true, tipo: null } })])
  })

  it('exclui WhatsApp Web, número de outra empresa, reações, falhas e mensagens sem wamid', () => {
    const records = planSentBackfill({
      numbers,
      recipients: [{ providerMessageId: 'x', status: 'falha', enviadoEm: new Date(), cobranca: null, campaign: { whatsappNumberId: 'n1', categoria: null } }],
      messages: [message({ status: 'falha' }), message({ canalMessageId: 'o', whatsappNumberId: 'outra' }), message({ canalMessageId: null }), message({ canalMessageId: 'r', tipo: 'reaction' })],
      attempts: [
        { phoneNumberId: 'web:6b079eb0a74e06efade175ab', idempotencyKey: 'k', payloadType: 'text', template: false, providerMessageId: '3EB0', em: new Date() },
        { phoneNumberId: 'P1', idempotencyKey: 'k', payloadType: 'reaction', template: false, providerMessageId: 'r2', em: new Date() },
      ],
    })
    expect(records).toEqual([])
  })
})

describe('migração whatsapp-sent-messages-backfill (ZC-62)', () => {
  // O que fica gravado é o primeiro upsert de cada wamid (`$setOnInsert` pelo índice único).
  const stored = () => {
    const result: Record<string, Record<string, unknown>> = {}
    for (const { filter, update } of mocks.upserts) result[String(filter.providerMessageId)] ??= update.$setOnInsert
    return result
  }

  it('grava em lotes (bulkWrite sem ordem) com $setOnInsert e retroativo, sem duplicar, e roda uma vez só', async () => {
    mocks.existing.add(`${COMPANY}:wamid.T1`) // já registrado: não é sobrescrito
    expect(await backfillSentMessages()).toBe(2)
    const byWamid = stored()
    expect(Object.keys(byWamid).sort()).toEqual(['wamid.A1', 'wamid.C1', 'wamid.T1'])
    // Destinatário da campanha vem antes da mensagem: a cobrança da Meta é a que fica.
    expect(byWamid['wamid.C1']).toMatchObject({ origem: 'campanha', retroativo: true, cobranca: { categoria: 'MARKETING', cobravel: true, tipo: null } })
    expect(byWamid['wamid.T1']).toMatchObject({ origem: 'manual', templateCategoria: 'UTILITY' })
    expect(String(mocks.upserts[0]!.filter.companyId)).toBe(COMPANY)
    expect(Object.keys(mocks.upserts[0]!.update)).toEqual(['$setOnInsert'])
    expect(mocks.bulkCalls.every((call) => call.ordered === false)).toBe(true)
    expect(mocks.markers.has(`whatsapp-sent-messages-backfill:${COMPANY}`)).toBe(true)

    mocks.upserts = []
    expect(await backfillSentMessages()).toBe(0)
    expect(mocks.upserts).toEqual([])
  })

  it('falha numa empresa: as outras concluem, o erro sobe sem marcador geral e a próxima execução retoma só a que faltou', async () => {
    mocks.companies = [OTHER, COMPANY]
    mocks.failing.add(OTHER)
    await expect(backfillSentMessages()).rejects.toThrow('1 empresa(s) com falha')
    expect(mocks.markers.has('whatsapp-sent-messages-backfill')).toBe(false)
    expect(mocks.markers.has(`whatsapp-sent-messages-backfill:${COMPANY}`)).toBe(true)
    expect(mocks.markers.has(`whatsapp-sent-messages-backfill:${OTHER}`)).toBe(false)

    mocks.failing.clear()
    mocks.upserts = []
    expect(await backfillSentMessages()).toBe(3)
    expect(mocks.upserts.every(({ filter }) => String(filter.companyId) === OTHER)).toBe(true)
    expect(mocks.markers.has('whatsapp-sent-messages-backfill')).toBe(true)
  })

  it('não bloqueia o boot: a migração dispara o preenchimento e retorna; falha só vai ao log', async () => {
    mocks.failing.add(COMPANY)
    let settled = false
    const pending = whatsappSentMessagesBackfillMigration.run().then(() => (settled = true))
    await pending
    expect(settled).toBe(true)
    await expect(startSentMessagesBackfill()).resolves.toBeUndefined()
    expect(mocks.markers.has('whatsapp-sent-messages-backfill')).toBe(false)
  })
})
