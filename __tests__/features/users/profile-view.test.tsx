/** @vitest-environment happy-dom */

import React from 'react'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { framerMotionMock } from '../../helpers/framer-motion'
import { tabRouter } from '../../helpers/tab-route'

/** "Meu perfil" (#298): abas pela URL, dados gerais e a Segurança (senha em desenvolvimento e "Excluir conta", ZC-80). */

const mocks = vi.hoisted(() => ({
  me: null as Record<string, unknown> | null,
  post: vi.fn(),
  put: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('next/navigation', async () => (await import('../../helpers/tab-route')).nextNavigationMock())
vi.mock('sonner', () => ({ toast: { success: mocks.toastSuccess, error: mocks.toastError } }))
vi.mock('@/lib/api', () => ({ default: { post: mocks.post, put: mocks.put, delete: vi.fn() }, apiErrorMessage: (_error: unknown, fallback: string) => fallback }))
vi.mock('@/features/users/hooks/useCurrentUser', () => ({
  CURRENT_USER_QUERY_KEY: ['current-user'],
  useCurrentUser: () => ({ data: mocks.me, isLoading: false, isError: false, refetch: vi.fn() }),
}))
vi.mock('@/features/layout/components/PageHeader', () => ({ PageHeader: ({ title, description }: { title: string; description: string }) => <header><h1>{title}</h1><p>{description}</p></header> }))

import { ProfileView } from '@/features/users/components/profile/ProfileView'

function renderView() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <ProfileView />
    </QueryClientProvider>,
  )
}

const type = (id: string, value: string) => fireEvent.change(document.getElementById(id)!, { target: { value } })

beforeEach(() => {
  vi.clearAllMocks()
  tabRouter.reset('/perfil')
  mocks.me = { _id: 'u1', nome: 'Ana Souza', email: 'ana@acme.com', fotoUrl: '', telefone: '5544999990000', cargos: [], empresas: [] }
})
afterEach(() => cleanup())

describe('Meu perfil (/perfil)', () => {
  it('abre em Dados gerais com nome, e-mail só leitura e celular; Salvar só habilita com alteração', () => {
    renderView()
    expect(screen.getByRole('heading', { name: 'Meu perfil' })).toBeTruthy()
    expect((screen.getByLabelText('Nome', { exact: false }) as HTMLInputElement).value).toBe('Ana Souza')
    const email = screen.getByLabelText('E-mail') as HTMLInputElement
    expect(email.value).toBe('ana@acme.com')
    expect(email.disabled).toBe(true)
    expect(screen.getByText('O e-mail é o seu login')).toBeTruthy()
    expect((document.getElementById('perfil-telefone') as HTMLInputElement).value).toBe('(44) 99999-0000')
    expect(screen.getByRole('button', { name: 'Salvar alterações' }).hasAttribute('disabled')).toBe(true)
  })

  it('salva nome e celular direto (sem código SMS) e avisa "Dados salvos"', async () => {
    mocks.put.mockResolvedValue({ data: { success: true, data: { nome: 'Ana Lima', telefone: '5544988887777' } } })
    renderView()
    type('perfil-nome', 'Ana Lima')
    type('perfil-telefone', '(44) 98888-7777')
    await act(async () => fireEvent.submit(screen.getByRole('button', { name: 'Salvar alterações' }).closest('form')!))
    await vi.waitFor(() => expect(mocks.put).toHaveBeenCalledWith('/users/me/profile', { nome: 'Ana Lima', telefone: '5544988887777' }))
    expect(mocks.toastSuccess).toHaveBeenCalledWith('Dados salvos')
  })

  it('/perfil/seguranca abre a Segurança como "Em desenvolvimento", sem campos de senha', () => {
    tabRouter.reset('/perfil/seguranca')
    renderView()
    expect(screen.getByText('Em desenvolvimento')).toBeTruthy()
    expect(document.querySelector('input[type="password"]')).toBeNull()
    expect(screen.queryByRole('button', { name: /senha/i })).toBeNull()
    expect(mocks.post).not.toHaveBeenCalled()
  })

  it('ZC-80: /perfil/seguranca mostra "Excluir conta" abaixo de "Senha e acesso", com o pedido por e-mail da própria conta', () => {
    tabRouter.reset('/perfil/seguranca')
    renderView()
    const senha = screen.getByText('Senha e acesso')
    const excluir = screen.getByRole('heading', { name: 'Excluir conta' })
    expect(senha.compareDocumentPosition(excluir) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    const mailto = screen.getByRole('link', { name: 'Solicitar exclusão por e-mail' }).getAttribute('href')!
    expect(mailto.startsWith('mailto:contato@zaturno.com.br?')).toBe(true)
    expect(decodeURIComponent(mailto)).toContain('E-mail da conta: ana@acme.com')
    expect(screen.getByRole('link', { name: 'Ver instruções completas' }).getAttribute('href')).toBe('/exclusao-de-dados')
  })

  it('ZC-80: o endereço antigo /perfil?aba=seguranca vai para /perfil/seguranca e abre "Excluir conta"', () => {
    tabRouter.reset('/perfil?aba=seguranca')
    renderView()
    expect(tabRouter.replace).toHaveBeenCalledWith('/perfil/seguranca')
    expect(screen.getByRole('heading', { name: 'Excluir conta' })).toBeTruthy()
  })

  it('ZC-80: no "Visualizar como" o pedido de exclusão é sempre da conta real, nunca do visualizado', () => {
    mocks.me = { ...mocks.me, simulacao: { tipo: 'usuario', alvoId: 'u2', alvoNome: 'Bruno Alvo', filial: null, restringeFilial: false } }
    tabRouter.reset('/perfil/seguranca')
    renderView()
    const mailto = decodeURIComponent(screen.getByRole('link', { name: 'Solicitar exclusão por e-mail' }).getAttribute('href')!)
    expect(mailto).toContain('E-mail da conta: ana@acme.com')
    expect(mailto).not.toMatch(/Bruno|u2/)
    // Nenhuma ação que apague a conta (de ninguém): só o pedido por e-mail e as instruções.
    expect(screen.queryByRole('button', { name: /excluir/i })).toBeNull()
  })
})
