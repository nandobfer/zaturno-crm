/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { toRoleLike } from '@nandobfer/perfix'
import { toast } from 'sonner'
import { makeRoleRow } from '../../helpers/auth'
import { tabRouter } from '../../helpers/tab-route'

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  put: vi.fn(),
  post: vi.fn(),
  permissions: { current: {} as Record<string, unknown> },
}))

vi.mock('next/navigation', async () => (await import('../../helpers/tab-route')).nextNavigationMock())
vi.mock('framer-motion', async () => (await import('../../helpers/framer-motion')).framerMotionMock())
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/api', () => {
  const api = { get: mocks.get, post: mocks.post, put: mocks.put, delete: vi.fn() }
  return { default: api, api, apiErrorMessage: (_e: unknown, fallback: string) => fallback }
})
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => mocks.permissions.current }))
vi.mock('@/features/users/hooks/useUsersAdmin', () => ({ useAdminUsers: () => ({ data: [], isLoading: false }) }))

import { RoleForm } from '@/features/roles/components/RoleForm'
import type { IRole } from '@/features/roles/types'

const clientRef = { current: null as null | QueryClient }
const ROLE_ID = 'a00000000000000000000004'
const respond = (data: unknown) => ({ data: { success: true, data } })

function adminPermissions() {
  return {
    userId: 'me',
    cargos: [toRoleLike(makeRoleRow('admin'))],
    isAdministrator: true,
    can: () => true,
    canAll: () => true,
    canAny: () => true,
  }
}

function renderForm(role?: IRole) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  clientRef.current = client
  const onCancel = vi.fn()
  render(
    <QueryClientProvider client={client}>
      <RoleForm role={role} onCancel={onCancel} />
    </QueryClientProvider>,
  )
  return { onCancel }
}

const vendedor = () => ({ ...makeRoleRow('vendedor', { _id: ROLE_ID }), usuariosCount: 0 }) as unknown as IRole
const openPermissions = () => fireEvent.mouseDown(screen.getByRole('tab', { name: 'Permissões' }))

beforeEach(() => {
  tabRouter.reset('/administracao/perfis/a00000000000000000000004/geral')
  vi.clearAllMocks()
  mocks.permissions.current = adminPermissions()
  mocks.put.mockResolvedValue(respond({}))
  mocks.get.mockImplementation(async (url: string) => {
    if (url === `/roles/${ROLE_ID}/learning-courses`) {
      return respond({
        cursos: [
          { id: 'c1', titulo: 'Vendas básico', status: 'publicado', marcado: true, excecoes: [] },
          { id: 'c2', titulo: 'Gestão', status: 'rascunho', marcado: false, excecoes: [] },
          { id: 'c3', titulo: 'Antigo', status: 'arquivado', marcado: false, excecoes: [] },
        ],
      })
    }
    return respond([])
  })
})

afterEach(cleanup)

describe('Perfis › grupo Aprender', () => {
  it('perfil novo: explica que é preciso salvar o perfil antes', () => {
    renderForm()
    openPermissions()
    expect(screen.getByText('Aprender')).toBeTruthy()
    expect(screen.getByText('Cursos que este perfil vê no Aprender. A mesma escolha aparece na aba Acesso de cada curso.')).toBeTruthy()
    expect(screen.getByText('Salve o perfil para escolher os cursos que ele vê.')).toBeTruthy()
    expect(mocks.get).not.toHaveBeenCalledWith(expect.stringContaining('learning-courses'))
  })

  it('Administrador: "O Administrador vê todos os cursos." e nenhuma opção', () => {
    renderForm({ ...makeRoleRow('admin', { _id: 'a00000000000000000000001' }), usuariosCount: 1 } as unknown as IRole)
    openPermissions()
    expect(screen.getByText('O Administrador vê todos os cursos.')).toBeTruthy()
    expect(screen.queryByRole('checkbox', { name: /Ver o curso/ })).toBeNull()
  })

  it('perfil existente: uma opção por curso, marcada conforme o curso, e o status quando não está publicado', async () => {
    renderForm(vendedor())
    openPermissions()

    const vendas = await screen.findByRole('checkbox', { name: 'Ver o curso Vendas básico' })
    expect(vendas.getAttribute('aria-checked')).toBe('true')
    expect(screen.getByRole('checkbox', { name: 'Ver o curso Gestão' }).getAttribute('aria-checked')).toBe('false')
    expect(screen.getByText('Rascunho')).toBeTruthy()
    expect(screen.getByText('Arquivado')).toBeTruthy()
    expect(screen.queryByText('Publicado')).toBeNull()
  })

  it('mostra "Exceto em: <empresas>" no curso marcado que tem exceções para este perfil e some se a opção for desmarcada', async () => {
    mocks.get.mockImplementation(async () =>
      respond({
        cursos: [
          { id: 'c1', titulo: 'Vendas básico', status: 'publicado', marcado: true, excecoes: ['Empresa B', 'Empresa C'] },
          { id: 'c2', titulo: 'Gestão', status: 'publicado', marcado: true, excecoes: [] },
        ],
      }),
    )
    renderForm(vendedor())
    openPermissions()

    const vendas = await screen.findByRole('checkbox', { name: 'Ver o curso Vendas básico' })
    expect(screen.getByText('Exceto em: Empresa B, Empresa C')).toBeTruthy()
    expect(screen.getAllByText(/Exceto em/)).toHaveLength(1)

    // Tirar o curso do perfil apaga as exceções dele ao salvar: o aviso não fica na tela.
    fireEvent.click(vendas)
    await waitFor(() => expect(screen.queryByText(/Exceto em/)).toBeNull())
  })

  it('grava no Salvar do perfil: primeiro o perfil, depois a lista de cursos (a mesma da aba Acesso do curso)', async () => {
    const { onCancel } = renderForm(vendedor())
    openPermissions()
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Ver o curso Gestão' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Ver o curso Vendas básico' }))
    expect(mocks.put).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))

    await waitFor(() => expect(onCancel).toHaveBeenCalled())
    const urls = mocks.put.mock.calls.map((call) => call[0])
    expect(urls).toEqual([`/roles/${ROLE_ID}`, `/roles/${ROLE_ID}/learning-courses`])
    expect(mocks.put.mock.calls[1]![1]).toEqual({ adicionar: ['c2'], remover: ['c1'] })
    expect(toast.success).toHaveBeenCalledWith('Perfil atualizado com sucesso')
  })

  it('salvar o perfil por outro motivo não desfaz o que outra pessoa mudou no curso enquanto a tela estava aberta', async () => {
    const { onCancel } = renderForm(vendedor())
    openPermissions()
    await screen.findByRole('checkbox', { name: 'Ver o curso Vendas básico' })
    // Outro administrador tira o Vendedor do curso "Vendas básico" e o põe em "Gestão"; o tempo real atualiza a consulta.
    mocks.get.mockImplementation(async () => respond({ cursos: [{ id: 'c1', titulo: 'Vendas básico', status: 'publicado', marcado: false, excecoes: [] }, { id: 'c2', titulo: 'Gestão', status: 'rascunho', marcado: true, excecoes: [] }, { id: 'c3', titulo: 'Antigo', status: 'arquivado', marcado: false, excecoes: [] }] }))
    await clientRef.current!.invalidateQueries()
    await waitFor(() => expect(mocks.get.mock.calls.filter((call) => String(call[0]).includes('learning-courses'))).toHaveLength(2))

    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Geral' }))
    fireEvent.change(await screen.findByRole('textbox', { name: 'Nome' }), { target: { value: 'Vendedor renomeado' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))

    await waitFor(() => expect(onCancel).toHaveBeenCalled())
    expect(mocks.put.mock.calls.map((call) => call[0])).toEqual([`/roles/${ROLE_ID}`])
  })

  it('só envia o que o próprio formulário mudou: a mudança de outra pessoa em outro curso não é revertida', async () => {
    const { onCancel } = renderForm(vendedor())
    openPermissions()
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Ver o curso Antigo' }))
    mocks.get.mockImplementation(async () => respond({ cursos: [{ id: 'c1', titulo: 'Vendas básico', status: 'publicado', marcado: false, excecoes: [] }, { id: 'c2', titulo: 'Gestão', status: 'rascunho', marcado: true, excecoes: [] }, { id: 'c3', titulo: 'Antigo', status: 'arquivado', marcado: false, excecoes: [] }] }))
    await clientRef.current!.invalidateQueries()

    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))

    await waitFor(() => expect(onCancel).toHaveBeenCalled())
    expect(mocks.put.mock.calls[1]![1]).toEqual({ adicionar: ['c3'], remover: [] })
  })

  it('ao abrir, ignora o cache antigo: só mostra o grupo depois de buscar dado atualizado', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
    client.setQueryData(['learning', 'role-courses', ROLE_ID], { cursos: [{ id: 'c1', titulo: 'Vendas básico', status: 'publicado', marcado: true, excecoes: [] }] })
    clientRef.current = client
    render(
      <QueryClientProvider client={client}>
        <RoleForm role={vendedor()} onCancel={vi.fn()} />
      </QueryClientProvider>,
    )
    openPermissions()
    expect((await screen.findByRole('checkbox', { name: 'Ver o curso Gestão' })).getAttribute('aria-checked')).toBe('false')
    expect(mocks.get).toHaveBeenCalledWith(`/roles/${ROLE_ID}/learning-courses`)
  })

  it('sem mudança nos cursos, a rota de cursos não é chamada', async () => {
    const { onCancel } = renderForm(vendedor())
    await screen.findByRole('textbox', { name: 'Nome' })
    openPermissions()
    await screen.findByRole('checkbox', { name: 'Ver o curso Vendas básico' })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(onCancel).toHaveBeenCalled())
    expect(mocks.put.mock.calls.map((call) => call[0])).toEqual([`/roles/${ROLE_ID}`])
  })

  it('se gravar os cursos falhar, a tela não fecha e avisa o erro', async () => {
    mocks.put.mockImplementation(async (url: string) => {
      if (url.endsWith('/learning-courses')) throw new Error('403')
      return respond({})
    })
    const { onCancel } = renderForm(vendedor())
    openPermissions()
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Ver o curso Gestão' }))
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Os cursos do perfil não foram atualizados'))
    expect(onCancel).not.toHaveBeenCalled()
  })

  it('sem roles.edit as opções ficam só para leitura', async () => {
    mocks.permissions.current = { ...adminPermissions(), isAdministrator: false, can: (key: string) => key === 'roles.view', canAll: () => false, canAny: () => false }
    renderForm(vendedor())
    openPermissions()
    expect((await screen.findByRole('checkbox', { name: 'Ver o curso Gestão' })).hasAttribute('disabled')).toBe(true)
  })
})
