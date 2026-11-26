import { afterEach, describe, expect, it, vi } from 'vitest'

/**
 * Hub dos turnos em andamento (ZC-55): quem se conecta no meio recebe o estado acumulado (sem duplicar), o realce na
 * tela não é reenviado, o `ping` mantém a conexão viva e o fim fecha as assinaturas.
 */

import { abortTurn, hasLiveTurn, launchDetachedTurn, registerTurn, subscribeTurn } from '@/features/assistant/server/turn-hub'
import { applyLiveLine } from '@/features/assistant/live-message'
import { ASSISTANT_STREAM_PING_MS } from '@/features/assistant/constants'
import type { AssistantLiveMessage, AssistantStreamLine } from '@/features/assistant/types'

const decoder = new TextDecoder()

async function readAll(stream: ReadableStream<Uint8Array>): Promise<AssistantStreamLine[]> {
  const reader = stream.getReader()
  let text = ''
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    text += decoder.decode(value)
  }
  return text.split('\n').filter(Boolean).map((line) => JSON.parse(line) as AssistantStreamLine)
}

afterEach(() => vi.useRealTimers())

describe('hub de turnos do assistente', () => {
  it('assinar no meio: turn-start + texto acumulado numa linha s\u00f3 e depois as linhas novas, sem duplicar', async () => {
    const turn = registerTurn('s1')
    turn.publish({ type: 'turn-start', messageId: 'm1', startedAt: '2026-11-26T12:00:00.000Z' })
    turn.publish({ type: 'text-delta', text: 'Ol\u00e1, ' })
    turn.publish({ type: 'text-delta', text: 'tudo ' })
    turn.publish({ type: 'client-action', action: { kind: 'highlight', alvos: ['x'], legenda: 'Aqui' } } as AssistantStreamLine)
    const late = readAll(subscribeTurn('s1')!)
    turn.publish({ type: 'text-delta', text: 'bem?' })
    turn.publish({ type: 'turn-end', messageId: 'm1', status: 'complete', errorCode: null })
    turn.finish()
    const lines = await late
    expect(lines).toEqual([
      { type: 'turn-start', messageId: 'm1', startedAt: '2026-11-26T12:00:00.000Z' },
      { type: 'text-delta', text: 'Ol\u00e1, tudo ' },
      { type: 'text-delta', text: 'bem?' },
      { type: 'turn-end', messageId: 'm1', status: 'complete', errorCode: null },
    ])
    // O realce na tela n\u00e3o \u00e9 reenviado a quem reconecta.
    expect(lines.some((line) => line.type === 'client-action')).toBe(false)
    let live: AssistantLiveMessage | null = null
    for (const line of lines.slice(0, 3)) live = applyLiveLine(live, line)
    expect(live?.parts).toEqual([{ type: 'text', text: 'Ol\u00e1, tudo bem?' }])
    expect(hasLiveTurn('s1')).toBe(false)
    expect(subscribeTurn('s1')).toBeNull()
  })

  it('cancelar a assinatura n\u00e3o aborta o turno; s\u00f3 abortTurn (o \"Parar\") aborta', async () => {
    const turn = registerTurn('s2')
    const reader = subscribeTurn('s2')!.getReader()
    await reader.cancel()
    turn.publish({ type: 'text-delta', text: 'segue' })
    expect(turn.signal.aborted).toBe(false)
    expect(abortTurn('s2')).toBe(true)
    expect(turn.signal.aborted).toBe(true)
    turn.finish()
    expect(abortTurn('s2')).toBe(false)
  })

  it('manda ping no intervalo para a conex\u00e3o n\u00e3o cair por inatividade', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    const turn = registerTurn('s3')
    const reader = subscribeTurn('s3')!.getReader()
    vi.advanceTimersByTime(ASSISTANT_STREAM_PING_MS)
    const { value } = await reader.read()
    expect(JSON.parse(decoder.decode(value))).toEqual({ type: 'ping' })
    turn.finish()
    expect((await reader.read()).done).toBe(true)
  })

  it('falha da tarefa solta vai para o tratamento (log + estado gravado), sem promessa sem catch', async () => {
    const onError = vi.fn()
    launchDetachedTurn(async () => {
      throw new Error('quebrou')
    }, onError)
    await vi.waitFor(() => expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: 'quebrou' })))
  })
})
