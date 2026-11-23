/**
 * @vitest-environment happy-dom
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { framerMotionMock } from '../../helpers/framer-motion'
import { DEFAULT_ASSISTANT_FEATURE } from '@/features/ai/schemas'

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('next/navigation', () => ({ usePathname: () => '/administracao/integracoes/ai', useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams() }))
vi.mock('@/lib/api', () => ({
  api: {
    get: vi.fn(async (url: string) => {
      if (url === '/ai/features/assistant') return { data: { success: true, data: { settings: DEFAULT_ASSISTANT_FEATURE, isDefault: true, availability: { available: false, reason: 'Desligado' }, updatedAt: null } } }
      if (url === '/ai/providers/status') return { data: { success: true, data: [] } }
      if (url === '/ai/assistant/tools')
        return { data: { data: [{ name: 'clientes_listar', title: 'Listar clientes', description: '', group: 'clientes', risk: 'read', permissions: ['clients.view'] }, { name: 'produtos_excluir', title: 'Excluir produto', description: '', group: 'produtos', risk: 'destructive', permissions: ['products.edit'] }] } }
      return new Promise(() => {})
    }),
  },
  apiErrorCode: () => null,
  apiErrorMessage: () => 'erro',
  unwrapApi: (data: { data: unknown }) => data.data,
}))

import { AssistantFeatureTab } from '@/features/assistant/components/settings/AssistantFeatureTab'

afterEach(cleanup)

function renderTab(readOnly = false) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <AssistantFeatureTab onDirtyChange={vi.fn()} readOnly={readOnly} />
    </QueryClientProvider>,
  )
}

describe('aba "Agente Assistente" em Integrações › Inteligência artificial', () => {
  it('Geral: nome de exibição inicializado com "Agente Titania" e as seções do Agente Opex', async () => {
    renderTab()
    const name = (await screen.findByLabelText('Nome de exibição')) as HTMLInputElement
    expect(name.value).toBe('Agente Titania')
    for (const section of ['Geral', 'Ferramentas', 'MCPs', 'Skills', 'Memórias']) expect(screen.getByRole('tab', { name: section })).toBeTruthy()
  })

  it('Geral: cor do botão escolhe entre preto (padrão) e cor primária', async () => {
    renderTab()
    const group = await screen.findByRole('radiogroup', { name: 'Cor do botão' })
    const black = screen.getByRole('radio', { name: 'Preto' })
    const primary = screen.getByRole('radio', { name: 'Cor primária' })
    expect(group.contains(black)).toBe(true)
    expect(black.getAttribute('aria-checked')).toBe('true')
    fireEvent.click(primary)
    expect(primary.getAttribute('aria-checked')).toBe('true')
    expect(black.getAttribute('aria-checked')).toBe('false')
  })

  it('sem integrations.ai.edit (somente leitura): o nome não é editável', async () => {
    renderTab(true)
    expect(((await screen.findByLabelText('Nome de exibição')) as HTMLInputElement).disabled).toBe(true)
  })

  it('Ferramentas: grupos do MCP do Zaturno, com a nota de que cada pessoa só usa o que o perfil permite', async () => {
    renderTab()
    fireEvent.mouseDown(await screen.findByRole('tab', { name: 'Ferramentas' }))
    fireEvent.click(screen.getByRole('tab', { name: 'Ferramentas' }))
    expect(await screen.findByText(/cada pessoa só usa as que o perfil dela permite/)).toBeTruthy()
    expect(screen.getByText('Clientes')).toBeTruthy()
  })
})
