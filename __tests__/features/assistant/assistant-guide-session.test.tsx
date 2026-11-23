/** @vitest-environment happy-dom */

import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'

vi.mock('framer-motion', async () => (await import('../../helpers/framer-motion')).framerMotionMock())
vi.mock('@/features/assistant/hooks/useAssistantSessions', () => ({ useUpdateAssistantSession: () => ({ mutate: vi.fn() }) }))

import { AssistantSessionRow } from '@/features/assistant/components/AssistantSessionRow'
import type { AssistantSessionDto } from '@/features/assistant/types'

const session = (overrides: Partial<AssistantSessionDto>): AssistantSessionDto => ({
  id: 's1',
  title: 'Conhecendo o dashboard',
  summary: '',
  titleSource: 'manual',
  status: 'idle',
  archived: false,
  messageCount: 0,
  lastMessageAt: '2026-11-22T10:00:00.000Z',
  createdAt: '2026-11-22T10:00:00.000Z',
  tipo: 'conversa',
  guia: null,
  ...overrides,
})

afterEach(cleanup)

describe('sessões de guia na lista do assistente (ZC-24)', () => {
  it('sessão de guia leva o selo "Guia", com o título do guia, e não é renomeável', () => {
    const open = vi.fn()
    render(<AssistantSessionRow session={session({ tipo: 'guia', guia: { id: 'g1', rota: '/{empresa}/dashboard' } })} active={false} onOpen={open} onDelete={vi.fn()} />)
    expect(screen.getByTestId('assistant-session-guide-badge').textContent).toBe('Guia')
    expect(screen.queryByRole('button', { name: 'Renomear' })).toBeNull()
    fireEvent.click(screen.getByText('Conhecendo o dashboard'))
    expect(open).toHaveBeenCalledWith('s1')
  })

  it('conversa comum não tem o selo e continua renomeável', () => {
    render(<AssistantSessionRow session={session({ title: 'Dúvida' })} active={false} onOpen={vi.fn()} onDelete={vi.fn()} />)
    expect(screen.queryByTestId('assistant-session-guide-badge')).toBeNull()
    expect(screen.getByRole('button', { name: 'Renomear' })).toBeTruthy()
  })
})
