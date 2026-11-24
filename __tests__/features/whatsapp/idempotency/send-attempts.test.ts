import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Types } from 'mongoose'

const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  findOne: vi.fn(),
  findOneAndUpdate: vi.fn(),
  updateOne: vi.fn(),
  existing: null as Record<string, unknown> | null,
  taken: null as Record<string, unknown> | null,
}))

vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }), logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/WhatsAppSendAttempt', () => ({
  WhatsAppSendAttempt: {
    create: mocks.create,
    findOne: (...args: unknown[]) => {
      mocks.findOne(...args)
      return { lean: async () => mocks.existing }
    },
    findOneAndUpdate: (...args: unknown[]) => {
      mocks.findOneAndUpdate(...args)
      return { lean: async () => mocks.taken }
    },
    updateOne: mocks.updateOne,
  },
}))

import { beginAttempt, finishAttempt, requestHashOf, SEND_LEASE_MS } from '@/features/whatsapp/idempotency/send-attempts'

const COMPANY = 'aaaaaaaaaaaaaaaaaaaaaaaa'
const NOW = new Date('2026-11-21T10:00:00Z')
const payload = { type: 'text', text: 'Olá' }
const input = { companyId: COMPANY, idempotencyKey: 'k1', messageId: 'm1', to: '5541999990000', payload, phoneNumberId: 'P1', wabaId: 'W1' }
const duplicate = Object.assign(new Error('E11000'), { code: 11000 })
const existingRow = (overrides: Record<string, unknown> = {}) => ({
  _id: new Types.ObjectId(),
  requestHash: requestHashOf(input.to, payload),
  state: 'in_progress',
  leaseUntil: new Date(NOW.getTime() + 10_000),
  result: null,
  tentativas: 1,
  ...overrides,
})

beforeEach(() => {
  vi.clearAllMocks()
  mocks.existing = null
  mocks.taken = null
})

describe('requestHashOf', () => {
  it('estável independente da ordem das chaves; muda com o conteúdo ou destino', () => {
    const a = requestHashOf('55', { type: 'text', text: 'Olá', nested: { b: 1, a: [1, { y: 2, x: 1 }] } })
    const b = requestHashOf('55', { nested: { a: [1, { x: 1, y: 2 }], b: 1 }, text: 'Olá', type: 'text' })
    expect(a).toBe(b)
    expect(requestHashOf('55', { type: 'text', text: 'Oi' })).not.toBe(requestHashOf('55', { type: 'text', text: 'Olá' }))
    expect(requestHashOf('56', payload)).not.toBe(requestHashOf('55', payload))
    // ZC-37: retomar a chave por outro número é outro pedido (conflito), nunca um envio silencioso pelo número novo.
    expect(requestHashOf('55', payload, 'n2')).not.toBe(requestHashOf('55', payload, 'n1'))
    expect(requestHashOf('55', payload, 'n1')).toBe(requestHashOf('55', payload, 'n1'))
  })
})

describe('beginAttempt', () => {
  it('primeira chamada: insere em andamento com lease e executa', async () => {
    const id = new Types.ObjectId()
    mocks.create.mockResolvedValue({ _id: id })
    expect(await beginAttempt({ ...input, payload: { type: 'template' } }, NOW)).toEqual({ kind: 'run', attemptId: id, tentativas: 1 })
    expect(mocks.create).toHaveBeenCalledWith(
      expect.objectContaining({ idempotencyKey: 'k1', state: 'in_progress', leaseUntil: new Date(NOW.getTime() + SEND_LEASE_MS), tentativas: 1, template: true, payloadType: 'template' }),
    )
  })

  it('chave já concluída com o mesmo conteúdo: devolve o resultado guardado', async () => {
    mocks.create.mockRejectedValue(duplicate)
    const result = { status: 'sent' as const, providerMessageId: 'wamid.1' }
    mocks.existing = existingRow({ state: 'completed', result, leaseUntil: null })
    expect(await beginAttempt(input, NOW)).toEqual({ kind: 'done', result })
    expect(mocks.findOneAndUpdate).not.toHaveBeenCalled()
  })

  it('mesma chave com outro conteúdo: conflito', async () => {
    mocks.create.mockRejectedValue(duplicate)
    mocks.existing = existingRow({ requestHash: 'outro', state: 'completed', result: { status: 'sent' } })
    expect(await beginAttempt(input, NOW)).toEqual({ kind: 'conflict' })
  })

  it('em andamento com lease válido: em andamento', async () => {
    mocks.create.mockRejectedValue(duplicate)
    mocks.existing = existingRow()
    expect(await beginAttempt(input, NOW)).toEqual({ kind: 'in_progress' })
    expect(mocks.findOneAndUpdate).not.toHaveBeenCalled()
  })

  it('lease vencido: retoma a chave e conta a tentativa', async () => {
    mocks.create.mockRejectedValue(duplicate)
    const row = existingRow({ leaseUntil: new Date(0) })
    mocks.existing = row
    mocks.taken = { ...row, tentativas: 2 }
    expect(await beginAttempt(input, NOW)).toEqual({ kind: 'run', attemptId: row._id, tentativas: 2 })
    expect(mocks.findOneAndUpdate).toHaveBeenCalledWith(
      { _id: row._id, state: 'in_progress', leaseUntil: row.leaseUntil },
      { $set: expect.objectContaining({ leaseUntil: new Date(NOW.getTime() + SEND_LEASE_MS) }), $inc: { tentativas: 1 } },
      expect.anything(),
    )
  })

  it('outro processo retomou antes: em andamento', async () => {
    mocks.create.mockRejectedValue(duplicate)
    mocks.existing = existingRow({ leaseUntil: new Date(0) })
    mocks.taken = null
    expect(await beginAttempt(input, NOW)).toEqual({ kind: 'in_progress' })
  })

  it('erro que não é de chave duplicada é propagado', async () => {
    mocks.create.mockRejectedValue(new Error('mongo fora'))
    await expect(beginAttempt(input, NOW)).rejects.toThrow('mongo fora')
  })
})

describe('finishAttempt', () => {
  it('falha repetível libera a chave (lease zerado, sem concluir)', async () => {
    const id = new Types.ObjectId()
    const result = { status: 'failed' as const, errorCode: 'RATE_LIMITED', retryable: true }
    await finishAttempt(id, result)
    expect(mocks.updateOne).toHaveBeenCalledWith({ _id: id }, { $set: { result, leaseUntil: new Date(0) } })
  })

  it('envio ou falha definitiva conclui a chave', async () => {
    const id = new Types.ObjectId()
    await finishAttempt(id, { status: 'sent', providerMessageId: 'wamid.1' })
    expect(mocks.updateOne).toHaveBeenLastCalledWith({ _id: id }, { $set: { result: { status: 'sent', providerMessageId: 'wamid.1' }, state: 'completed', leaseUntil: null } })
    await finishAttempt(id, { status: 'failed', retryable: false })
    expect(mocks.updateOne).toHaveBeenLastCalledWith({ _id: id }, { $set: expect.objectContaining({ state: 'completed' }) })
  })
})
