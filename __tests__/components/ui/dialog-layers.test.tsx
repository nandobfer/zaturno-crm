/**
 * @vitest-environment happy-dom
 */
import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { AssistantSessionDto } from '@/features/assistant/types'

/**
 * Camadas (ZC-55 reaberta): diálogos, alertas e gavetas de `src/components/ui` usam as camadas do DS — fundo em
 * `z-blanket`, conteúdo em `z-modal` (mesmo papel do `Modal`/`Drawer` do DS). Com `z-50`, a confirmação de excluir
 * uma conversa abria atrás do chat do assistente (`z-modal`). O happy-dom não calcula empilhamento: aqui se afirma a
 * camada e o portal; a ordem de pintura em si é conferida no navegador.
 */

vi.mock('framer-motion', async () => (await import('../../helpers/framer-motion')).framerMotionMock())
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))
vi.mock('@/lib/api', () => ({ api: { get: vi.fn(async () => ({ data: { data: [] } })), patch: vi.fn(), delete: vi.fn() }, apiErrorCode: () => null }))

import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet'
import { AssistantSessionsPanel } from '@/features/assistant/components/AssistantSessionsPanel'

afterEach(cleanup)

const NUMERIC_LAYER = /(^|\s)z-(\d+|\[)/

function expectLayers(content: HTMLElement) {
  const overlay = document.body.querySelector<HTMLElement>('.fixed.inset-0[data-state="open"]')
  expect(overlay).not.toBeNull()
  expect(overlay!.classList.contains('z-blanket')).toBe(true)
  expect(content.classList.contains('z-modal')).toBe(true)
  expect(overlay!.className).not.toMatch(NUMERIC_LAYER)
  expect(content.className).not.toMatch(NUMERIC_LAYER)
}

const session = (id: string): AssistantSessionDto => ({
  id,
  title: 'Nova conversa',
  summary: '',
  titleSource: 'auto',
  status: 'idle',
  archived: false,
  messageCount: 0,
  lastMessageAt: '2026-11-26T10:00:00.000Z',
  createdAt: '2026-11-26T10:00:00.000Z',
  tipo: 'conversa',
  guia: null,
})

describe('diálogos de src/components/ui nas camadas do DS', () => {
  it('ConfirmDialog: fundo em z-blanket e conteúdo em z-modal', async () => {
    render(<ConfirmDialog open onOpenChange={() => undefined} title="Excluir a conversa?" confirmLabel="Excluir" onConfirm={() => undefined} />)
    expectLayers(await screen.findByRole('alertdialog'))
  })

  it('DialogContent: fundo em z-blanket e conteúdo em z-modal', async () => {
    render(
      <Dialog open>
        <DialogContent aria-describedby={undefined}>
          <DialogTitle>Título</DialogTitle>
        </DialogContent>
      </Dialog>,
    )
    expectLayers(await screen.findByRole('dialog'))
  })

  it('SheetContent: fundo em z-blanket e conteúdo em z-modal', async () => {
    render(
      <Sheet open>
        <SheetContent aria-describedby={undefined}>
          <SheetTitle>Título</SheetTitle>
        </SheetContent>
      </Sheet>,
    )
    expectLayers(await screen.findByRole('dialog'))
  })

  it('excluir uma conversa na lista do assistente abre a confirmação no body, fora do chat, em z-modal', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    client.setQueryData(['assistant', 'sessions'], [session('x')])
    render(
      <QueryClientProvider client={client}>
        <div data-testid="assistant-panel" className="z-modal">
          <AssistantSessionsPanel displayName="Agente Titania" activeId={null} onOpen={() => undefined} onNew={() => undefined} onClose={() => undefined} />
        </div>
      </QueryClientProvider>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Excluir' }))
    const confirm = await screen.findByRole('alertdialog')
    expect(screen.getByTestId('assistant-panel').contains(confirm)).toBe(false)
    expectLayers(confirm)
  })
})
