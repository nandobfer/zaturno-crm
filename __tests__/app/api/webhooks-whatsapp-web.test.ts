import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { Types } from 'mongoose'

/**
 * Webhook público do WhatsApp Web (ZC-47): autenticado só pelo segredo da instância. 401 sem segredo ou com segredo
 * errado; 200 e descarte para instância inexistente ou excluída; o segredo nunca vai ao log.
 */

const mocks = vi.hoisted(() => ({ instance: null as Record<string, unknown> | null, process: vi.fn(), after: vi.fn(), logs: [] as unknown[] }))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/logger', () => {
  const record = (...args: unknown[]) => mocks.logs.push(args)
  return { loggerFor: () => ({ info: record, warn: record, error: record, debug: record }) }
})
vi.mock('@/lib/crypto/secretBox', () => ({ decryptSecret: (box: { valor: string }) => box.valor }))
vi.mock('@/lib/after-response', () => ({ runAfterResponse: (_label: string, task: () => unknown) => (mocks.after(), task()) }))
vi.mock('@/lib/db/models/WhatsAppWebInstance', () => ({ WhatsAppWebInstance: { findById: () => ({ lean: async () => mocks.instance }) }, WhatsAppWebSeenEvent: {} }))
vi.mock('@/features/whatsapp/evolution/server/webhook', async (importOriginal) => ({ ...(await importOriginal<object>()), processWhatsAppWebEvent: mocks.process }))

import { POST } from '@/app/api/webhooks/whatsapp-web/[instanceId]/route'

const ID = new Types.ObjectId().toString()
const SECRET = 'segredo-da-instancia-123'
const BODY = JSON.stringify({ event: 'messages.upsert', instance: 'zt_x', apikey: 'CHAVE-GLOBAL', data: {} })

const call = (headers: Record<string, string> = {}, id = ID, body = BODY) =>
  POST(new NextRequest(`http://x/api/webhooks/whatsapp-web/${id}`, { method: 'POST', body, headers }), { params: Promise.resolve({ instanceId: id }) })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.logs = []
  mocks.instance = { _id: ID, companyId: new Types.ObjectId(), removidaEm: null, ativo: true, webhookSecret: { valor: SECRET } }
})

describe('POST /api/webhooks/whatsapp-web/{instanceId}', () => {
  it('sem segredo ou com segredo errado: 401, sem processar', async () => {
    expect((await call()).status).toBe(401)
    expect((await call({ 'x-zaturno-webhook-secret': 'outro' })).status).toBe(401)
    expect(mocks.process).not.toHaveBeenCalled()
  })

  it('segredo certo: 200 logo e processa depois da resposta', async () => {
    const response = await call({ 'x-zaturno-webhook-secret': SECRET })
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ received: true, outcome: 'recebido' })
    expect(mocks.after).toHaveBeenCalledTimes(1)
    expect(mocks.process).toHaveBeenCalledWith(mocks.instance, expect.objectContaining({ event: 'messages.upsert' }))
  })

  it('instância inexistente, excluída ou id inválido: 200 e descarte', async () => {
    mocks.instance = null
    expect(await (await call({ 'x-zaturno-webhook-secret': SECRET })).json()).toEqual({ received: true, outcome: 'ignorado' })
    mocks.instance = { _id: ID, removidaEm: new Date(), webhookSecret: null }
    expect((await call({ 'x-zaturno-webhook-secret': SECRET })).status).toBe(200)
    expect((await call({ 'x-zaturno-webhook-secret': SECRET }, 'nao-e-id')).status).toBe(200)
    expect(mocks.process).not.toHaveBeenCalled()
  })

  it('corpo que não é JSON: 400; o segredo e a chave nunca vão ao log', async () => {
    expect((await call({ 'x-zaturno-webhook-secret': SECRET }, ID, 'nao-json')).status).toBe(400)
    await call({ 'x-zaturno-webhook-secret': 'errado' })
    const logged = JSON.stringify(mocks.logs)
    expect(logged).not.toContain(SECRET)
    expect(logged).not.toContain('CHAVE-GLOBAL')
  })
})
