/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { toRoleLike } from '@nandobfer/perfix'
import { makeRoleRow } from '../../helpers/auth'
import { tabRouter } from '../../helpers/tab-route'

const mocks = vi.hoisted(() => ({
  post: vi.fn(),
  put: vi.fn(),
  get: vi.fn(),
  permissions: { current: {} as Record<string, unknown> },
  users: { current: [] as unknown[] },
}))

vi.mock('framer-motion', async () => (await import('../../helpers/framer-motion')).framerMotionMock())
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/api', () => {
  const api = { get: mocks.get, post: mocks.post, put: mocks.put, delete: vi.fn() }
  return { default: api, api, apiErrorMessage: (_e: unknown, fallback: string) => fallback }
})
vi.mock('next/navigation', async () => (await import('../../helpers/tab-route')).nextNavigationMock())
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => mocks.permissions.current }))
vi.mock('@/features/users/hooks/useUsersAdmin', () => ({ useAdminUsers: () => ({ data: mocks.users.current, isLoading: false }) }))

import { RoleForm } from '@/features/roles/components/RoleForm'
import { requiresForPath } from '@/features/layout/utils/route-permissions'
import type { IRole } from '@/features/roles/types'

function permissionsFor(slug: string, keys: string[] = []) {
  const cargos = [toRoleLike(makeRoleRow(slug))]
  const all = slug === 'admin'
  return {
    userId: 'me',
    cargos,
    isAdministrator: all,
    can: (key: string) => all || keys.includes(key),
    canAll: (list: string[]) => all || list.every((key) => keys.includes(key)),
    canAny: (list: string[]) => all || list.some((key) => keys.includes(key)),
  }
}

function renderForm(role?: IRole) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  const onCancel = vi.fn()
  render(
    <QueryClientProvider client={client}>
      <RoleForm role={role} onCancel={onCancel} />
    </QueryClientProvider>,
  )
  return { onCancel }
}

const tab = (name: string) => fireEvent.mouseDown(screen.getByRole('tab', { name }))
const checkbox = (name: string) => screen.getByRole('checkbox', { name })
/** Escopos usam o Checkbox do DS (Radix): o estado fica em `aria-checked`, não em `.checked`. */
const scopeChecked = (label: string) => screen.getByLabelText(label).getAttribute('aria-checked') === 'true'

beforeEach(() => {
  tabRouter.reset('/administracao/perfis/r1/geral')
  vi.clearAllMocks()
  mocks.permissions.current = permissionsFor('admin')
  mocks.users.current = []
  mocks.post.mockResolvedValue({ data: { success: true, data: { _id: 'novo' } } })
  mocks.put.mockResolvedValue({ data: { success: true, data: {} } })
})

afterEach(cleanup)

describe('RoleForm — árvore de permissões', () => {
  it('marcar uma ação marca também a folha `view` do grupo (dependência)', () => {
    renderForm()
    tab('Permissões')
    fireEvent.click(screen.getByText('Clientes'))
    expect(checkbox('Visualizar clientes e contatos').getAttribute('aria-checked')).toBe('false')

    fireEvent.click(checkbox('Exportar clientes'))

    expect(checkbox('Exportar clientes').getAttribute('aria-checked')).toBe('true')
    expect(checkbox('Visualizar clientes e contatos').getAttribute('aria-checked')).toBe('true')
    expect(checkbox('Clientes').getAttribute('aria-checked')).toBe('mixed')
  })
})

describe('RoleForm — escopos de dados', () => {
  it('um checkbox por escopo com explicação; a seleção vai no payload do submit', async () => {
    const { onCancel } = renderForm()
    fireEvent.change(screen.getByRole('textbox', { name: 'Nome' }), { target: { value: 'Analista' } })

    expect(screen.getByText('Vê apenas dados das filiais vinculadas ao usuário na empresa')).toBeTruthy()
    expect(screen.getByText('Vê apenas itens próprios e itens sem responsável')).toBeTruthy()
    fireEvent.click(screen.getByLabelText('Restringir por carteira'))

    tab('Permissões')
    fireEvent.click(screen.getByText('Clientes'))
    fireEvent.click(checkbox('Exportar clientes'))

    fireEvent.submit(document.getElementById('role-form')!)

    await waitFor(() => expect(mocks.post).toHaveBeenCalled())
    const [path, payload] = mocks.post.mock.calls[0]!
    expect(path).toBe('/roles')
    expect(payload).toMatchObject({ nome: 'Analista', escopos: ['empresa', 'carteira'], ativo: true })
    expect([...payload.permissoes].sort()).toEqual(['clients.export', 'clients.view'])
    await waitFor(() => expect(onCancel).toHaveBeenCalled())
  })

  it('perfil novo começa restrito por empresa; desmarcar avisa que acessa todas as empresas', () => {
    renderForm()
    const empresa = screen.getByLabelText('Restringir por empresa')
    expect(scopeChecked('Restringir por empresa')).toBe(true)
    expect(screen.queryByText(/todas as empresas ativas/)).toBeNull()

    fireEvent.click(empresa)
    expect(screen.getByText(/todas as empresas ativas/)).toBeTruthy()
  })

  it('restrição por filial só habilita com a de empresa; desmarcar empresa desmarca filial', () => {
    renderForm()
    fireEvent.click(screen.getByLabelText('Restringir por filial'))
    expect(scopeChecked('Restringir por filial')).toBe(true)

    fireEvent.click(screen.getByLabelText('Restringir por empresa'))
    expect(scopeChecked('Restringir por filial')).toBe(false)
    expect((screen.getByLabelText('Restringir por filial') as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText(/exige a restrição por empresa/)).toBeTruthy()
  })

  it('restringir por filial mostra o aviso de quem não tem filial vinculada; desmarcar esconde', () => {
    renderForm()
    expect(screen.queryByRole('note')).toBeNull()

    fireEvent.click(screen.getByLabelText('Restringir por filial'))
    expect(within(screen.getByRole('note')).getByText(/sem filial vinculada/)).toBeTruthy()

    fireEvent.click(screen.getByLabelText('Restringir por filial'))
    expect(screen.queryByRole('note')).toBeNull()
  })

  it('perfil existente carrega os escopos e alerta membros sem filial', () => {
    const role = { ...makeRoleRow('gerente', { _id: 'a00000000000000000000003' }), usuariosCount: 1 } as unknown as IRole
    mocks.users.current = [
      { id: 'u1', nome: 'Sem Filial', email: 'u1@x.com', ativo: true, cargos: [{ id: role._id, nome: 'Gerente', cor: 'azul' }], empresas: [{ companyId: 'c1', filiais: [] }] },
    ]
    renderForm(role)

    expect(scopeChecked('Restringir por filial')).toBe(true)
    expect(scopeChecked('Restringir por carteira')).toBe(false)
    expect(screen.getByRole('alert').textContent).toContain('1 membro deste perfil não possui filial associada.')
  })

  it('Administrador: escopos e árvore bloqueados', () => {
    const role = { ...makeRoleRow('admin', { _id: 'a00000000000000000000001' }), usuariosCount: 1 } as unknown as IRole
    renderForm(role)
    expect((screen.getByLabelText('Restringir por filial') as HTMLButtonElement).disabled).toBe(true)
    tab('Permissões')
    expect(screen.getByText(/todas as permissões/)).toBeTruthy()
  })

  it('sem roles.edit a tela é só leitura (Fechar, sem Salvar)', () => {
    mocks.permissions.current = permissionsFor('custom', ['roles.view'])
    const role = { ...makeRoleRow('vendedor', { _id: 'a00000000000000000000004' }), usuariosCount: 0 } as unknown as IRole
    renderForm(role)
    expect((screen.getByRole('textbox', { name: 'Nome' }) as HTMLInputElement).disabled).toBe(true)
    expect(screen.getByRole('button', { name: 'Fechar' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Salvar' })).toBeNull()
  })
})

describe('rotas de Perfis', () => {
  it('lista/detalhe exigem roles.view; criar exige roles.edit', () => {
    expect(requiresForPath('/administracao/perfis', 'admin')).toEqual(['roles.view'])
    expect(requiresForPath('/administracao/perfis/a00000000000000000000003', 'admin')).toEqual(['roles.view'])
    expect(requiresForPath('/administracao/perfis/novo', 'admin')).toEqual(['roles.edit'])
  })
})

describe('abas do formulário de perfil no caminho (ZC-27)', () => {
  it('trocar de aba muda o caminho; aba que o perfil novo não tem cai na Geral; o endereço antigo ?aba= redireciona', () => {
    renderForm({ ...makeRoleRow('gerente', { _id: 'a00000000000000000000003' }), usuariosCount: 1 } as unknown as IRole)
    tab('Permissões')
    expect(tabRouter.path).toBe('/administracao/perfis/a00000000000000000000003/permissoes')
    cleanup()
    tabRouter.reset('/administracao/perfis/novo/membros')
    renderForm()
    expect(tabRouter.replace).toHaveBeenCalledWith('/administracao/perfis/novo/geral')
    expect(screen.queryByRole('tab', { name: 'Membros' })).toBeNull()
  })
})
