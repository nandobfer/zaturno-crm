/** @vitest-environment happy-dom */

import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

vi.mock('framer-motion', async () => (await import('../../helpers/framer-motion')).framerMotionMock())
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }))

import React from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ThemeColorForm } from '@nandobfer/integracoes/tema/react'
import { temaClientOptions } from '@/features/integrations/components/tema/tema-module'
import { derivePlatformTheme, PLATFORM_HUE_SHIFT } from '@/lib/platform-theme/derive'

/**
 * Editor da integração Tema com as peças do Zaturno (ZC-79): o aviso "Cor ajustada para leitura" passou a ser o
 * padrão da lib (`deriveTheme(...).adjusted` com o hueShift do Zaturno) e aparece nos mesmos casos de antes; a prévia é
 * a do Zaturno, só com Escuro e Claro.
 */

function renderEditor(primaria: string | null) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <ThemeColorForm settings={{ primaria, version: 1, assets: {} }} readOnly={false} options={temaClientOptions()} />
    </QueryClientProvider>,
  )
}

const notice = () => screen.queryByText('Cor ajustada para leitura')

afterEach(cleanup)

describe('editor do Tema (ZC-79)', () => {
  it('opções do Zaturno: hueShift do layout, prévia própria e sem isAdjusted (vale o da lib)', () => {
    const options = temaClientOptions()
    expect(options.hueShift).toBe(PLATFORM_HUE_SHIFT)
    expect(options.isAdjusted).toBeUndefined()
    expect(options.defaultPrimary).toBe('#29FA94')
  })

  it('cor de fábrica: sem aviso; a prévia mostra só Escuro e Claro (com o painel)', () => {
    renderEditor(null)
    expect(notice()).toBeNull()
    const preview = screen.getByTestId('platform-theme-preview')
    const labels = within(preview).getAllByRole('figure').map((figure) => figure.querySelector('figcaption')!.textContent)
    expect(labels).toEqual(['Escuro', 'Claro (hub e administração)'])
  })

  it('cor que precisa de ajuste: o aviso aparece, como no derivePlatformTheme', () => {
    expect(derivePlatformTheme('#1C5D7A').adjusted).toBe(true)
    renderEditor('#1C5D7A')
    expect(notice()).toBeTruthy()
  })

  it('trocar para uma cor sem ajuste tira o aviso', async () => {
    expect(derivePlatformTheme('#808080').adjusted).toBe(false)
    renderEditor('#1C5D7A')
    fireEvent.change(screen.getByLabelText('Escolher a cor primária'), { target: { value: '#808080' } })
    await waitFor(() => expect(notice()).toBeNull())
  })
})
