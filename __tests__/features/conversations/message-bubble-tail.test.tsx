/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn(), info: vi.fn() } }))
vi.mock('next/navigation', () => ({ useParams: () => ({ slug: 'acme' }) }))

import { MessageTimeline } from '@/features/conversations/components/MessageTimeline'
import type { MessageDto } from '@/features/conversations/types'

const at = (minute: number) => new Date(2026, 10, 21, 12, minute).toISOString()
const msg = (id: string, minute: number, over: Partial<MessageDto> = {}): MessageDto => ({
  kind: 'message', id, direcao: 'entrada', autor: 'cliente', autorNome: null, tipo: 'text', conteudo: { texto: `Texto ${id}` },
  status: 'recebida', erro: null, botaoRespondidoId: null, canalMessageId: `wamid.${id}`, reacoes: [], citada: null, em: at(minute), ...over,
})
const out = (id: string, minute: number, over: Partial<MessageDto> = {}) => msg(id, minute, { direcao: 'saida', autor: 'usuario', autorNome: 'Fernando Burgos', status: 'enviada', ...over })

function renderTimeline(items: MessageDto[]) {
  return render(<MessageTimeline items={items} optOut={false} canRetry conversationId="conv1" contactName="Maria" currentUserId="u1" />)
}
const row = (container: HTMLElement, id: string) => container.querySelector(`[data-message-id="${id}"]`) as HTMLElement
const tail = (container: HTMLElement, id: string) => row(container, id).querySelector('[data-bubble-tail]')

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn()
})
afterEach(() => cleanup())

describe('cauda do balão de mensagem', () => {
  it('aparece só no primeiro balão de cada sequência, nas duas direções', () => {
    const { container } = renderTimeline([msg('i1', 1), msg('i2', 2), out('o1', 3), out('o2', 4)])
    expect(tail(container, 'i1')?.getAttribute('data-bubble-tail')).toBe('in')
    expect(tail(container, 'i2')).toBeNull()
    expect(tail(container, 'o1')?.getAttribute('data-bubble-tail')).toBe('out')
    expect(tail(container, 'o2')).toBeNull()
  })

  it('fica colada na lateral do balão (borda transparente do lado do balão) com o canto reto', () => {
    const { container } = renderTimeline([msg('i1', 1), out('o1', 2)])
    const inTail = tail(container, 'i1') as HTMLElement
    expect(inTail.classList.contains('-left-2')).toBe(true)
    expect(inTail.classList.contains('border-l-transparent')).toBe(true)
    expect(inTail.classList.contains('border-r-transparent')).toBe(false)
    expect(inTail.classList.contains('border-t-wa-in')).toBe(true)
    expect(inTail.parentElement?.classList.contains('rounded-tl-none')).toBe(true)

    const outTail = tail(container, 'o1') as HTMLElement
    expect(outTail.classList.contains('-right-2')).toBe(true)
    expect(outTail.classList.contains('border-r-transparent')).toBe(true)
    expect(outTail.classList.contains('border-l-transparent')).toBe(false)
    expect(outTail.classList.contains('border-t-wa-out')).toBe(true)
    expect(outTail.parentElement?.classList.contains('rounded-tr-none')).toBe(true)
  })

  it('figurinha não tem cauda; reação e falha mantêm a cauda do primeiro balão', () => {
    const { container } = renderTimeline([
      msg('s1', 1, { tipo: 'sticker', conteudo: {} }),
      out('f1', 2, { status: 'falha', erro: { code: 'X', message: 'Falhou' } as MessageDto['erro'] }),
      msg('r1', 3, { reacoes: [{ emoji: '👍', autor: 'usuario', userId: 'u1' }] as MessageDto['reacoes'] }),
    ])
    expect(tail(container, 's1')).toBeNull()
    expect(tail(container, 'f1')?.getAttribute('data-bubble-tail')).toBe('out')
    expect(tail(container, 'r1')?.getAttribute('data-bubble-tail')).toBe('in')
  })
})
