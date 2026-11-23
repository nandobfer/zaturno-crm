/**
 * @vitest-environment happy-dom
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('@/features/assistant/hooks/useAssistantSessions', () => {
  const message = {
    id: 'm1',
    role: 'assistant',
    kind: 'message',
    text: 'Olá',
    clientMessageId: null,
    parts: [{ type: 'text', text: 'Olá' }],
    status: 'complete',
    errorCode: null,
    createdAt: '2026-11-23T10:00:00.000Z',
  }
  return {
    useAssistantStatus: () => ({ data: { avatar: { size: 40, markWidth: 90, gap: 8, offsetY: 0, background: 'surface', ring: 'strong', opacity: 80 } } }),
    useAssistantSession: () => ({ data: { session: { id: 's1', status: 'idle' }, messages: [message] }, isLoading: false, isError: false, refetch: vi.fn() }),
  }
})
vi.mock('@/features/assistant/hooks/useAssistantTurn', () => ({ useAssistantTurn: () => ({ running: false, pendingUser: null, live: null, send: vi.fn(), decide: vi.fn(), stop: vi.fn() }) }))

import { AssistantChat } from '@/features/assistant/components/chat/AssistantChat'

afterEach(cleanup)

describe('o chat aplica o avatar configurado (ZC-32)', () => {
  it('leva o avatar do status até a mensagem renderizada', () => {
    render(<AssistantChat sessionId="s1" displayName="Agente Titania" slug={null} />)
    const avatar = screen.getByTestId('assistant-avatar')
    expect(avatar.getAttribute('data-size')).toBe('40')
    expect(avatar.style.width).toBe('40px')
    expect(avatar.style.height).toBe('40px')
    expect(avatar.style.marginTop).toBe('0px')
    expect(avatar.style.opacity).toBe('0.8')
    expect(avatar.classList.contains('bg-card')).toBe(true)
    expect(avatar.classList.contains('ring-2')).toBe(true)
  })
})
