/**
 * @vitest-environment happy-dom
 */
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

/** Cartão do arquivo gerado na conversa (ZC-30): nome, tamanho e páginas; Baixar pede a URL à rota autenticada. */

const mocks = vi.hoisted(() => ({ get: vi.fn(), toastError: vi.fn(), assign: vi.fn(), reduced: false, card: [] as Array<Record<string, unknown>> }))

vi.mock('framer-motion', () => {
  const MOTION_PROPS = new Set(['initial', 'animate', 'exit', 'variants', 'transition', 'layout'])
  const motion = new Proxy(
    {},
    {
      get: (_target, tag: string) =>
        function Motion({ children, ...props }: Record<string, unknown> & { children?: React.ReactNode }) {
          if (props['data-testid'] === 'assistant-file-card') mocks.card.push(props)
          return React.createElement(tag, Object.fromEntries(Object.entries(props).filter(([key]) => !MOTION_PROPS.has(key))), children)
        },
    },
  )
  return { motion, AnimatePresence: ({ children }: { children: React.ReactNode }) => <>{children}</>, useReducedMotion: () => mocks.reduced }
})
vi.mock('@/lib/api', () => ({ api: { get: mocks.get } }))
vi.mock('sonner', () => ({ toast: { error: mocks.toastError } }))

import { AssistantFileCard, fileSizeLabel } from '@/features/assistant/components/chat/AssistantFileCard'
import { ReportDownloadContext } from '@/features/assistant/hooks/useReportDownload'

const file = { id: 'r1', nome: 'desempenho-do-time-2026-11-23.pdf', tamanho: 48_213, paginas: 2, empresa: 'acme' }

function renderCard(value = file) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <ReportDownloadContext.Provider value={{ companySlug: 'outra' }}>
        <AssistantFileCard file={value} />
      </ReportDownloadContext.Provider>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.reduced = false
  mocks.card = []
  Object.defineProperty(window, 'location', { configurable: true, value: { ...window.location, assign: mocks.assign } })
})
afterEach(cleanup)

describe('AssistantFileCard', () => {
  it('mostra nome, tamanho e páginas, sem link nem URL', () => {
    renderCard()
    expect(screen.getByText(file.nome)).toBeTruthy()
    expect(screen.getByText('47 KB · 2 páginas · PDF')).toBeTruthy()
    expect(document.querySelector('a')).toBeNull()
  })

  it('Baixar pede a URL assinada à rota da empresa do arquivo e abre o download', async () => {
    mocks.get.mockResolvedValue({ data: { data: { url: 'https://s3.exemplo/a.pdf' } } })
    renderCard()
    fireEvent.click(screen.getByRole('button', { name: 'Baixar' }))
    await waitFor(() => expect(mocks.assign).toHaveBeenCalledWith('https://s3.exemplo/a.pdf'))
    expect(mocks.get).toHaveBeenCalledWith('/acme/reports/r1/pdf', { params: { download: 1 } })
  })

  it('arquivo sem empresa gravada usa a empresa aberta', async () => {
    mocks.get.mockResolvedValue({ data: { data: { url: 'https://s3.exemplo/a.pdf' } } })
    renderCard({ ...file, empresa: null } as never)
    fireEvent.click(screen.getByRole('button', { name: 'Baixar' }))
    await waitFor(() => expect(mocks.get).toHaveBeenCalledWith('/outra/reports/r1/pdf', { params: { download: 1 } }))
  })

  it('falha no download vira toast em pt-BR', async () => {
    mocks.get.mockRejectedValue(new Error('403'))
    renderCard()
    fireEvent.click(screen.getByRole('button', { name: 'Baixar' }))
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith('Não consegui preparar o download agora. Tente novamente em instantes.'))
    expect(mocks.assign).not.toHaveBeenCalled()
  })

  it('entra com deslocamento curto; com movimento reduzido, sem animação de entrada', () => {
    renderCard()
    expect(mocks.card.at(-1)!.initial).toEqual({ opacity: 0, y: 6 })
    cleanup()
    mocks.reduced = true
    renderCard()
    expect(mocks.card.at(-1)!.initial).toBeUndefined()
  })

  it('tamanho legível', () => {
    expect(fileSizeLabel(512)).toBe('512 B')
    expect(fileSizeLabel(2_400_000)).toBe('2,3 MB')
  })
})
