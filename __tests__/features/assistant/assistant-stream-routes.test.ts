import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Reconexão (`GET …/stream`) e \"Parar\" (`POST …/stop`) do turno em andamento (ZC-55): sempre da própria pessoa
 * (conversa alheia ou inexistente → 404).
 */

const USER = '999999999999999999999999'
const SESSION = 'dddddddddddddddddddddddd'

const mocks = vi.hoisted(() => ({
  session: null as null | { _id: string; status: string },
  updateOne: vi.fn(async () => ({ modifiedCount: 1 })),
}))

vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/db/models/Assistant', () => ({ AssistantSession: { updateOne: mocks.updateOne } }))
vi.mock('@/features/assistant/server/sessions', async () => {
  const { DomainError } = await import('@/lib/auth/company-route')
  return {
    loadOwnSession: async (id: string, userId: string) => {
      if (!mocks.session || id !== SESSION || userId !== USER) throw new DomainError(404, 'Conversa não encontrada', 'NOT_FOUND')
      return mocks.session
    },
    toSessionDto: (doc: { _id: string; status: string }) => ({ id: doc._id, status: doc.status }),
  }
})
vi.mock('@/features/assistant/constants', async (importOriginal) => ({ ...(await importOriginal<object>()), ASSISTANT_REMOTE_TURN_POLL_MS: 5 }))

import { requestTurnStop, turnStreamFor } from '@/features/assistant/server/turn-control'
import { registerTurn } from '@/features/assistant/server/turn-hub'

const decoder = new TextDecoder()
async function readAll(stream: ReadableStream<Uint8Array>) {
  const reader = stream.getReader()
  let text = ''
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    text += decoder.decode(value)
  }
  return text.split('\n').filter(Boolean).map((line) => JSON.parse(line) as Record<string, unknown>)
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.session = { _id: SESSION, status: 'running' }
})

describe('GET …/stream (reconexão)', () => {
  it('conversa de outra pessoa ou inexistente: 404', async () => {
    await expect(turnStreamFor(SESSION, 'outra-pessoa')).rejects.toMatchObject({ status: 404 })
    mocks.session = null
    await expect(turnStreamFor(SESSION, USER)).rejects.toMatchObject({ status: 404 })
  })

  it('turno deste processo: reenvia o acumulado e segue ao vivo', async () => {
    const turn = registerTurn(SESSION)
    turn.publish({ type: 'turn-start', messageId: 'm1', startedAt: 'x' })
    turn.publish({ type: 'text-delta', text: 'Parcial' })
    const lines = readAll(await turnStreamFor(SESSION, USER))
    turn.publish({ type: 'text-delta', text: ' e mais' })
    turn.finish()
    expect((await lines).map((line) => line.type)).toEqual(['turn-start', 'text-delta', 'text-delta'])
  })

  it('sem turno em andamento: manda a sessão e fecha na hora', async () => {
    mocks.session = { _id: SESSION, status: 'idle' }
    expect(await readAll(await turnStreamFor(SESSION, USER))).toEqual([{ type: 'session', session: { id: SESSION, status: 'idle' } }])
  })

  it('turno em outra instância: espera no banco e fecha com a sessão quando ela sai de \"respondendo\"', async () => {
    const pending = readAll(await turnStreamFor(SESSION, USER))
    await new Promise((resolve) => setTimeout(resolve, 20))
    mocks.session = { _id: SESSION, status: 'idle' }
    expect(await pending).toEqual([{ type: 'session', session: { id: SESSION, status: 'idle' } }])
  })
})

describe('POST …/stop (Parar)', () => {
  it('marca o pedido na sessão (para outra instância) e aborta o turno deste processo', async () => {
    const turn = registerTurn(SESSION)
    expect(await requestTurnStop(SESSION, USER)).toEqual({ stopped: true })
    expect(turn.signal.aborted).toBe(true)
    expect(mocks.updateOne).toHaveBeenCalledWith(expect.objectContaining({ status: 'running' }), { $set: { stopRequestedAt: expect.any(Date) } })
    turn.finish()
  })

  it('sem turno em andamento: não faz nada', async () => {
    mocks.session = { _id: SESSION, status: 'idle' }
    expect(await requestTurnStop(SESSION, USER)).toEqual({ stopped: false })
    expect(mocks.updateOne).not.toHaveBeenCalled()
  })

  it('conversa de outra pessoa: 404, sem marcar', async () => {
    await expect(requestTurnStop(SESSION, 'outra-pessoa')).rejects.toMatchObject({ status: 404 })
    expect(mocks.updateOne).not.toHaveBeenCalled()
  })
})
