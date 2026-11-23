/**
 * @vitest-environment happy-dom
 */
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'

/**
 * Posicionamento do popover do chat: o Content do Radix é substituído por um que guarda as props recebidas, porque o
 * happy-dom não calcula o posicionamento do floating-ui. A conta em si (onde o painel fica na janela) está em
 * `fab-position.test.ts`; aqui se garante que o Surface a usa.
 */
const mocks = vi.hoisted(() => ({ content: [] as Record<string, unknown>[] }))

vi.mock('framer-motion', async () => (await import('../../helpers/framer-motion')).framerMotionMock())
vi.mock('radix-ui', async (importOriginal) => {
  const actual = await importOriginal<typeof import('radix-ui')>()
  const Pass = ({ children }: { children?: React.ReactNode }) => <>{children}</>
  const Content = ({ children, sideOffset, alignOffset, avoidCollisions, side, align }: Record<string, unknown> & { children?: React.ReactNode }) => {
    mocks.content.push({ sideOffset, alignOffset, avoidCollisions, side, align })
    return <>{children}</>
  }
  return { ...actual, Popover: { ...actual.Popover, Root: Pass, Anchor: Pass, Portal: Pass, Content } }
})
vi.mock('@/features/assistant/components/AssistantPanel', () => ({
  AssistantPanel: ({ maximized, onToggleMaximize }: { maximized: boolean; onToggleMaximize?: () => void }) => (
    <button type="button" onClick={onToggleMaximize}>
      {maximized ? 'Recolher' : 'Expandir'}
    </button>
  ),
}))

import { AssistantSurface } from '@/features/assistant/components/AssistantSurface'
import { maximizedPanelOffsets, type FabPosition } from '@/features/assistant/fab-position'

function renderSurface(fabPosition: FabPosition) {
  return render(
    <AssistantSurface open onOpenChange={vi.fn()} mobile={false} trigger={<button type="button">FAB</button>} fabPosition={fabPosition} displayName="Agente Titania" canConfigure={false} slug={null} unavailableReason={null} />,
  )
}
const lastContent = () => mocks.content.at(-1)!
const panelStyle = () => screen.getByTestId('assistant-panel').getAttribute('style') ?? ''

beforeEach(() => {
  mocks.content = []
})
afterEach(cleanup)

describe('posicionamento do chat do assistente no desktop', () => {
  it('sem expandir: acima do FAB (12 px), com o colisor ligado e limitado ao espaço disponível', () => {
    renderSurface({ right: 24, bottom: 24 })
    expect(lastContent()).toEqual({ side: 'top', align: 'end', sideOffset: 12, alignOffset: 0, avoidCollisions: true })
    expect(panelStyle()).toContain('--radix-popover-content-available-height')
    expect(panelStyle()).toContain('--radix-popover-content-available-width')
  })

  it('expandido: deslocamentos de maximizedPanelOffsets pela posição do FAB, sem colisor e sem o limite de espaço', () => {
    const position = { right: 300, bottom: 400 }
    renderSurface(position)
    fireEvent.click(screen.getByRole('button', { name: 'Expandir' }))
    const expected = maximizedPanelOffsets(position, 24)
    expect(expected).toEqual({ sideOffset: 24 - 400 - 56, alignOffset: 24 - 300 })
    expect(lastContent()).toMatchObject({ ...expected, avoidCollisions: false })
    expect(panelStyle()).not.toContain('--radix-popover-content-available')
    expect(screen.getByTestId('assistant-panel').getAttribute('data-maximized')).toBe('true')
  })

  it('recolher volta ao posicionamento ancorado no FAB', () => {
    renderSurface({ right: 24, bottom: 24 })
    fireEvent.click(screen.getByRole('button', { name: 'Expandir' }))
    expect(lastContent()).toMatchObject({ sideOffset: -56, alignOffset: 0, avoidCollisions: false })
    fireEvent.click(screen.getByRole('button', { name: 'Recolher' }))
    expect(lastContent()).toMatchObject({ sideOffset: 12, alignOffset: 0, avoidCollisions: true })
  })
})
