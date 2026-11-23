/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

const mocks = vi.hoisted(() => ({
  post: vi.fn(),
  patch: vi.fn(),
  effective: { current: new Set<string>() },
  restritos: { current: [] as string[] },
}))

vi.mock('framer-motion', async () => (await import('../../helpers/framer-motion')).framerMotionMock())
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), useParams: () => ({ slug: 'acme' }) }))
vi.mock('@/lib/api', () => {
  const api = { get: vi.fn(), post: mocks.post, patch: mocks.patch, put: vi.fn(), delete: vi.fn() }
  return { default: api, api, apiErrorMessage: (_e: unknown, fallback: string) => fallback }
})
vi.mock('@/features/users/hooks/usePermissions', () => ({
  usePermissions: () => ({ effective: mocks.effective.current, escoposRestritos: mocks.restritos.current, can: (key: string) => mocks.effective.current.has('*') || mocks.effective.current.has(key) }),
}))

import { CompanyRoleForm } from '@/features/company-roles/components/CompanyRoleForm'
import type { CompanyRoleDto } from '@/features/company-roles/types'

const EDITOR = ['company.roles.view', 'company.roles.edit', 'funnel.view', 'funnel.move']

function renderForm(role?: CompanyRoleDto) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <CompanyRoleForm role={role} onCancel={vi.fn()} />
    </QueryClientProvider>,
  )
}

const role = (overrides: Partial<CompanyRoleDto> = {}): CompanyRoleDto => ({
  _id: 'a00000000000000000000005',
  slug: 'vendedor',
  nome: 'Vendedor',
  descricao: '',
  cor: 'cinza',
  permissoes: ['funnel.view', 'clients.view'],
  escopos: ['empresa'],
  ativo: true,
  usuariosCount: 0,
  origem: 'sincronizado',
  somenteLeitura: false,
  origemRoleId: 'b00000000000000000000005',
  origemNome: 'Vendedor',
  ...overrides,
})

const tab = (name: string) => fireEvent.mouseDown(screen.getByRole('tab', { name }))

beforeEach(() => {
  vi.clearAllMocks()
  mocks.effective.current = new Set(EDITOR)
  mocks.restritos.current = []
  mocks.post.mockResolvedValue({ data: { success: true, data: { _id: 'novo' } } })
  mocks.patch.mockResolvedValue({ data: { success: true, data: {} } })
})

afterEach(cleanup)

describe('formulário de perfil da empresa (ZC-26)', () => {
  it('a árvore nunca mostra Administração e Integrações — nem para quem tem `*`', () => {
    mocks.effective.current = new Set(['*'])
    renderForm()
    tab('Permissões')
    expect(screen.queryByText('Administração')).toBeNull()
    expect(screen.queryByText('Integrações')).toBeNull()
    expect(screen.getByText('Clientes')).toBeTruthy()
  })

  it('ao criar, só aparecem as permissões que quem edita tem', () => {
    renderForm()
    tab('Permissões')
    expect(screen.getByText('Funil')).toBeTruthy()
    expect(screen.queryByText('Clientes')).toBeNull()
  })

  it('"Restringir por empresa" fica marcado e travado', () => {
    renderForm()
    const empresa = screen.getByLabelText('Restringir por empresa') as HTMLButtonElement
    expect(empresa.getAttribute('aria-checked')).toBe('true')
    expect(empresa.disabled).toBe(true)
  })

  it('P3: avisa as permissões ocultas e as MANTÉM no que é salvo', async () => {
    renderForm(role())
    expect(screen.getByText('Sincronizado com o global')).toBeTruthy()
    tab('Permissões')
    expect(screen.getByText(/1 permissão que você não possui/)).toBeTruthy()
    fireEvent.submit(document.getElementById('company-role-form')!)
    await waitFor(() => expect(mocks.patch).toHaveBeenCalled())
    const [path, payload] = mocks.patch.mock.calls[0]!
    expect(path).toBe('/acme/roles/a00000000000000000000005')
    expect(payload.permissoes).toEqual(expect.arrayContaining(['funnel.view', 'clients.view']))
    expect(payload.escopos).toContain('empresa')
  })

  it('F7: a restrição de dados de quem cria fica marcada, travada e vai no payload', async () => {
    mocks.restritos.current = ['empresa', 'filial']
    renderForm()
    const filial = screen.getByLabelText('Restringir por filial') as HTMLButtonElement
    expect(filial.getAttribute('aria-checked')).toBe('true')
    expect(filial.disabled).toBe(true)
    expect((screen.getByLabelText('Restringir por carteira') as HTMLButtonElement).disabled).toBe(false)
    fireEvent.change(screen.getByRole('textbox', { name: 'Nome' }), { target: { value: 'Atendente' } })
    tab('Permissões')
    fireEvent.click(screen.getByText('Funil'))
    fireEvent.submit(document.getElementById('company-role-form')!)
    await waitFor(() => expect(mocks.post).toHaveBeenCalled())
    expect(mocks.post.mock.calls[0]![1].escopos).toEqual(expect.arrayContaining(['empresa', 'filial']))
  })

  it('perfil do dono: só leitura, sem "Salvar", com o aviso do dono', () => {
    renderForm(role({ origem: 'dono', somenteLeitura: true, permissoes: ['*'], origemRoleId: null }))
    expect(screen.getByText('Perfil do dono da empresa')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Salvar' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Fechar' })).toBeTruthy()
  })
})
