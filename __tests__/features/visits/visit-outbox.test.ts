import { beforeEach, describe, expect, it, vi } from 'vitest'
import { enqueue, flushOutbox, isRetryable, markOffline, outboxSnapshot, resetOutboxForTests, type OutboxItem, type OutboxSender } from '@/features/visits/offline/visit-outbox'

/** Fila do aparelho para o check-in/check-out sem internet (issue #51). Sem IndexedDB no node: fila em memória. */

const networkError = () => Object.assign(new Error('Network Error'), { response: undefined })
const httpError = (status: number) => Object.assign(new Error('HTTP'), { response: { status, data: { error: 'Recusado' } } })

function sender(overrides: Partial<OutboxSender> = {}): OutboxSender & { sent: Array<{ item: OutboxItem; body: Record<string, unknown> }> } {
  const sent: Array<{ item: OutboxItem; body: Record<string, unknown> }> = []
  return {
    sent,
    uploadPhoto: vi.fn(async (_slug: string, visitId: string, photo) => `companies/c/visits/${visitId}/${photo.field}.jpg`),
    send: vi.fn(async (item: OutboxItem, body: Record<string, unknown>) => {
      sent.push({ item, body })
      return { id: item.visitId }
    }),
    ...overrides,
  }
}

const base = { slug: 'acme', clientId: 'c1', clientNome: 'Fazenda Boa Vista' }

beforeEach(() => resetOutboxForTests())

describe('fila de visitas do aparelho', () => {
  it('envia em ordem, sobe as fotos antes e põe as chaves no corpo (inclusive dos campos "Fotos")', async () => {
    await enqueue({ ...base, kind: 'checkin', visitId: 'v1', body: { id: 'v1', fotos: [] }, photos: [{ field: 'fotos', blob: new Blob(['a']), mimeType: 'image/jpeg' }] }, 1)
    await enqueue({ ...base, kind: 'checkout', visitId: 'v1', body: { resultado: 'venda', respostas: { area: 10 } }, photos: [{ field: 'respostas.lavoura', blob: new Blob(['b']), mimeType: 'image/jpeg' }] }, 2)
    const api = sender()
    const outcomes = await flushOutbox(api)
    expect([...outcomes.values()].map((item) => item.status)).toEqual(['sent', 'sent'])
    expect(api.sent.map((entry) => entry.item.kind)).toEqual(['checkin', 'checkout'])
    expect(api.sent[0]!.body.fotos).toEqual(['companies/c/visits/v1/fotos.jpg'])
    expect(api.sent[1]!.body.respostas).toEqual({ area: 10, lavoura: ['companies/c/visits/v1/respostas.lavoura.jpg'] })
    expect(outboxSnapshot()).toHaveLength(0)
  })

  it('sem rede, o item fica guardado e o check-out espera o check-in da mesma visita', async () => {
    await enqueue({ ...base, kind: 'checkin', visitId: 'v1', body: {}, photos: [] }, 1)
    await enqueue({ ...base, kind: 'checkout', visitId: 'v1', body: {}, photos: [] }, 2)
    const api = sender({ send: vi.fn(async () => Promise.reject(networkError())) })
    const outcomes = await flushOutbox(api)
    expect([...outcomes.values()].map((item) => item.status)).toEqual(['pending', 'pending'])
    expect(api.send).toHaveBeenCalledTimes(1)
    expect(outboxSnapshot()).toHaveLength(2)
  })

  it('erro de regra (4xx) tira o item da fila e avisa', async () => {
    await enqueue({ ...base, kind: 'checkin', visitId: 'v1', body: {}, photos: [] }, 1)
    const rejected = vi.fn()
    const outcomes = await flushOutbox(sender({ send: vi.fn(async () => Promise.reject(httpError(409))) }), rejected)
    expect(outcomes.get('checkin:v1')).toMatchObject({ status: 'rejected' })
    expect(rejected).toHaveBeenCalledWith(expect.objectContaining({ visitId: 'v1' }), expect.anything())
    expect(outboxSnapshot()).toHaveLength(0)
  })

  it('só recusa de regra de negócio (400, 404, 409, 422) sai da fila; rede, 5xx e sessão expirada tentam de novo', () => {
    expect(isRetryable(networkError())).toBe(true)
    expect(isRetryable(httpError(503))).toBe(true)
    expect(isRetryable(httpError(401))).toBe(true)
    expect(isRetryable(httpError(403))).toBe(true)
    for (const status of [400, 404, 409, 422]) expect(isRetryable(httpError(status))).toBe(false)
  })

  it('sessão expirada (401) ao voltar a conexão mantém o check-in guardado', async () => {
    await enqueue({ ...base, kind: 'checkin', visitId: 'v1', body: {}, photos: [] }, 1)
    const rejected = vi.fn()
    const outcomes = await flushOutbox(sender({ send: vi.fn(async () => Promise.reject(httpError(401))) }), rejected)
    expect(outcomes.get('checkin:v1')).toMatchObject({ status: 'pending' })
    expect(rejected).not.toHaveBeenCalled()
    expect(outboxSnapshot()).toHaveLength(1)
  })

  it('registro que não saiu na hora passa a ir como feito sem internet', async () => {
    await enqueue({ ...base, kind: 'checkin', visitId: 'v1', body: { offline: false }, photos: [] }, 1)
    await markOffline('checkin:v1')
    const api = sender()
    await flushOutbox(api)
    expect(api.sent[0]!.body.offline).toBe(true)
  })
})
