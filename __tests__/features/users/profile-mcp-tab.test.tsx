/** @vitest-environment happy-dom */

import React from 'react'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { framerMotionMock } from '../../helpers/framer-motion'
import { tabRouter } from '../../helpers/tab-route'

/** Meu perfil › Acesso por agentes (MCP) (ZC-19): aba só com a permissão; gerar mostra o valor uma única vez. */

const mocks = vi.hoisted(() => ({
  me: null as Record<string, unknown> | null,
  get: vi.fn(),
  post: vi.fn(),
  del: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('next/navigation', async () => (await import('../../helpers/tab-route')).nextNavigationMock())
vi.mock('sonner', () => ({ toast: { success: mocks.toastSuccess, error: mocks.toastError } }))
vi.mock('@/lib/api', () => {
  const client = { get: mocks.get, post: mocks.post, put: vi.fn(), delete: mocks.del }
  return { default: client, api: client, apiErrorMessage: (_error: unknown, fallback: string) => fallback }
})
vi.mock('@/features/users/hooks/useCurrentUser', () => ({
  CURRENT_USER_QUERY_KEY: ['current-user'],
  useCurrentUser: () => ({ data: mocks.me, isLoading: false, isError: false, refetch: vi.fn() }),
}))
vi.mock('@/features/layout/components/PageHeader', () => ({ PageHeader: ({ title }: { title: string }) => <h1>{title}</h1> }))

import { ProfileView } from '@/features/users/components/profile/ProfileView'

const role = (permissoes: string[]) => ({ _id: 'r1', slug: 'custom', nome: 'Custom', cor: 'cinza', posicao: 1, ativo: true, escopos: [], permissoes })
const meWith = (permissoes: string[]) => ({ _id: 'u1', nome: 'Ana', email: 'ana@acme.com', fotoUrl: '', telefone: '', cargos: [role(permissoes)], empresas: [] })
const token = { id: 'dddddddddddddddddddddddd', nome: 'OpenCode', prefixo: 'ztn_AbCd1234', acesso: 'leitura', dominios: ['clientes'], criadoEm: '2026-11-20T10:00:00.000Z', ultimoUsoEm: null, expiraEm: '2027-02-18T10:00:00.000Z' }

function renderView() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <ProfileView />
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  tabRouter.reset('/perfil/mcp')
  mocks.get.mockResolvedValue({ data: { success: true, data: [token] } })
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: vi.fn().mockResolvedValue(undefined) }, configurable: true })
})
afterEach(() => cleanup())

describe('Meu perfil › Acesso por agentes (MCP)', () => {
  it('sem a permissão, a aba não existe e /perfil/mcp cai em Dados gerais', () => {
    mocks.me = meWith(['clients.view'])
    renderView()
    expect(screen.queryByRole('tab', { name: /Acesso por agentes/ })).toBeNull()
    expect(screen.getByLabelText('E-mail')).toBeTruthy()
    expect(mocks.get).not.toHaveBeenCalled()
  })

  it('só com view: metadados do token (prefixo, acesso, domínios, último uso), sem gerar nem revogar', async () => {
    mocks.me = meWith(['profile.api_token.view'])
    renderView()
    expect(screen.getByRole('tab', { name: /Acesso por agentes/ })).toBeTruthy()
    expect(await screen.findByText('OpenCode')).toBeTruthy()
    expect(screen.getByText('ztn_AbCd1234…')).toBeTruthy()
    expect(screen.getByText(/Somente leitura · Clientes/)).toBeTruthy()
    expect(screen.getByText(/ainda não usado/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Gerar token' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Revogar' })).toBeNull()
    expect(mocks.get).toHaveBeenCalledWith('/users/me/api-tokens')
  })

  it('com manage: gera e mostra o valor completo uma única vez', async () => {
    mocks.me = meWith(['profile.api_token.view', 'profile.api_token.manage'])
    mocks.post.mockResolvedValue({ data: { success: true, data: { token: 'ztn_valorCompletoDoToken', item: { ...token, id: 'eeeeeeeeeeeeeeeeeeeeeeee' } } } })
    renderView()
    await screen.findByText('OpenCode')
    fireEvent.click(screen.getByRole('button', { name: 'Gerar token' }))
    fireEvent.change(document.getElementById('personal-token-nome')!, { target: { value: 'Claude' } })
    await act(async () => fireEvent.submit(document.getElementById('personal-token-nome')!.closest('form')!))
    await vi.waitFor(() => expect(mocks.post).toHaveBeenCalledWith('/users/me/api-tokens', expect.objectContaining({ nome: 'Claude', acesso: 'leitura', expiracao: '90' })))
    expect((await screen.findByTestId('personal-token-value')).textContent).toBe('ztn_valorCompletoDoToken')
    fireEvent.click(screen.getByRole('button', { name: 'Concluir' }))
    await vi.waitFor(() => expect(screen.queryByTestId('personal-token-value')).toBeNull())
    expect(document.body.textContent).not.toContain('ztn_valorCompletoDoToken')
  })

  it('revogar pede confirmação e chama o DELETE', async () => {
    mocks.me = meWith(['profile.api_token.view', 'profile.api_token.manage'])
    mocks.del.mockResolvedValue({ data: { success: true, data: { revogado: true } } })
    renderView()
    await screen.findByText('OpenCode')
    fireEvent.click(screen.getByRole('button', { name: 'Revogar' }))
    expect(screen.getByText('Revogar o token “OpenCode”?')).toBeTruthy()
    expect(mocks.del).not.toHaveBeenCalled()
    await act(async () => fireEvent.click(screen.getAllByRole('button', { name: 'Revogar' }).at(-1)!))
    await vi.waitFor(() => expect(mocks.del).toHaveBeenCalledWith(`/users/me/api-tokens/${token.id}`))
  })
})
