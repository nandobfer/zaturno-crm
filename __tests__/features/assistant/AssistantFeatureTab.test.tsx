/**
 * @vitest-environment happy-dom
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { framerMotionMock } from '../../helpers/framer-motion'
import { tabRouter } from '../../helpers/tab-route'
import { DEFAULT_ASSISTANT_FEATURE } from '@/features/ai/schemas'

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('next/navigation', async () => (await import('../../helpers/tab-route')).nextNavigationMock())
vi.mock('@/lib/api', () => ({
  api: {
    get: vi.fn(async (url: string) => {
      if (url === '/ai/features/assistant') return { data: { success: true, data: { settings: DEFAULT_ASSISTANT_FEATURE, isDefault: true, availability: { available: false, reason: 'Desligado' }, updatedAt: null } } }
      if (url === '/ai/providers/status') return { data: { success: true, data: [] } }
      if (url === '/ai/assistant/tools')
        return { data: { data: [{ name: 'clientes_listar', title: 'Listar clientes', description: '', group: 'clientes', risk: 'read', permissions: ['clients.view'] }, { name: 'produtos_excluir', title: 'Excluir produto', description: '', group: 'produtos', risk: 'destructive', permissions: ['products.edit'] }] } }
      return new Promise(() => {})
    }),
    put: vi.fn(async (_url: string, body: Record<string, unknown>) => ({ data: { success: true, data: { settings: body, isDefault: false, availability: { available: false, reason: 'Desligado' }, updatedAt: new Date().toISOString() } } })),
  },
  apiErrorCode: () => null,
  apiErrorMessage: () => 'erro',
  unwrapApi: (data: { data: unknown }) => data.data,
}))

import { AssistantFeatureTab } from '@/features/assistant/components/settings/AssistantFeatureTab'
import { api } from '@/lib/api'

afterEach(cleanup)

function renderTab(readOnly = false, client = new QueryClient({ defaultOptions: { queries: { retry: false } } })) {
  return render(
    <QueryClientProvider client={client}>
      <AssistantFeatureTab onDirtyChange={vi.fn()} readOnly={readOnly} />
    </QueryClientProvider>,
  )
}

describe('aba "Agente Assistente" em Integrações › Agentes', () => {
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

  it('salvar envia a cor escolhida e invalida o status do assistente (o FAB muda na hora)', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const invalidate = vi.spyOn(client, 'invalidateQueries')
    renderTab(false, client)
    fireEvent.click(await screen.findByRole('radio', { name: 'Cor primária' }))
    fireEvent.click(screen.getByRole('button', { name: /Salvar/ }))
    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: ['assistant', 'status'] }))
    expect(vi.mocked(api.put)).toHaveBeenCalledWith('/ai/features/assistant', expect.objectContaining({ fabColor: 'primary' }))
  })

  it('ZC-88: Geral escolhe a entrega das ferramentas (sob demanda por padrão) e o salvar leva o modo', async () => {
    renderTab()
    const group = await screen.findByRole('radiogroup', { name: 'Entrega das ferramentas' })
    const dynamic = screen.getByRole('radio', { name: 'Sob demanda' })
    const full = screen.getByRole('radio', { name: 'Catálogo completo' })
    expect(group.contains(full)).toBe(true)
    expect(dynamic.getAttribute('aria-checked')).toBe('true')
    fireEvent.click(full)
    expect(full.getAttribute('aria-checked')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: /Salvar/ }))
    await waitFor(() => expect(vi.mocked(api.put)).toHaveBeenCalledWith('/ai/features/assistant', expect.objectContaining({ toolLoading: 'full' })))
  })

  it('Geral: avatar das respostas com os padrões, e o salvar leva os campos', async () => {
    renderTab()
    expect(await screen.findByRole('heading', { name: 'Avatar das respostas' })).toBeTruthy()
    const size = (await screen.findByLabelText('Tamanho do avatar (px)')) as HTMLInputElement
    expect(size.value).toBe('28')
    fireEvent.change(size, { target: { value: '36' } })
    fireEvent.click(screen.getByRole('button', { name: /Salvar/ }))
    await waitFor(() => expect(vi.mocked(api.put)).toHaveBeenCalledWith('/ai/features/assistant', expect.objectContaining({ avatar: expect.objectContaining({ size: 36 }) })))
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

describe('seções do Agente Assistente no caminho (ZC-27)', () => {
  it('cada seção tem caminho; o endereço antigo ?secao= redireciona e seção fora das visíveis cai na Geral', async () => {
    renderTab()
    await screen.findByRole('tab', { name: /Memórias/ })
    fireEvent.mouseDown(screen.getByRole('tab', { name: /Memórias/ }))
    expect(tabRouter.replace).toHaveBeenCalledWith('/administracao/integracoes/ia/assistente/memorias')
    cleanup()
    tabRouter.reset('/administracao/integracoes/ia/assistente?secao=mcps')
    renderTab()
    await waitFor(() => expect(tabRouter.replace).toHaveBeenCalledWith('/administracao/integracoes/ia/assistente/mcps'))
    cleanup()
    tabRouter.reset('/administracao/integracoes/ia/assistente/nao-existe')
    renderTab()
    await waitFor(() => expect(tabRouter.replace).toHaveBeenCalledWith('/administracao/integracoes/ia/assistente/geral'))
  })
})

describe('busca de ferramentas só na seção dela (ZC-28) com as seções no caminho (ZC-27)', () => {
  it('sair de Ferramentas tira ?ferramenta= da URL e mantém os outros parâmetros', async () => {
    tabRouter.reset('/administracao/integracoes/ia/assistente/ferramentas?ferramenta=whatsapp&outro=1')
    renderTab()
    await screen.findByRole('tab', { name: /Memórias/ })
    fireEvent.mouseDown(screen.getByRole('tab', { name: /Memórias/ }))
    await waitFor(() => expect(tabRouter.path).toBe('/administracao/integracoes/ia/assistente/memorias'))
    await waitFor(() => expect(window.location.search).toBe('?outro=1'))
  })
})
