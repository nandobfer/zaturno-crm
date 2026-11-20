/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

const mocks = vi.hoisted(() => ({ mutateAsync: vi.fn() }))

vi.mock('framer-motion', async () => (await import('../../helpers/framer-motion')).framerMotionMock())
vi.mock('@/features/users/hooks/useUsersAdmin', () => ({
  useAssignableRoles: () => ({ data: [], isLoading: false }),
  useSaveUser: () => ({ mutateAsync: mocks.mutateAsync, isPending: false }),
}))
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ isAdministrator: true }) }))
vi.mock('@/features/companies/hooks/useCompanies', () => ({
  useCompanies: () => ({ data: [] }),
  useBranches: () => ({ data: [], isLoading: false }),
  useRegions: () => ({ data: [], isLoading: false }),
}))

import { UserFormDialog } from '@/features/users/components/UserFormDialog'

afterEach(cleanup)

describe('cadastro de usuário passo a passo', () => {
  it('avançar para "Empresas e filiais" não envia o cadastro nem fecha o diálogo', async () => {
    const onOpenChange = vi.fn()
    render(<UserFormDialog open user={null} isSelf={false} onOpenChange={onOpenChange} />)

    fireEvent.change(await screen.findByLabelText(/Nome/), { target: { value: 'Ana Souza' } })
    fireEvent.change(screen.getByLabelText(/E-mail/), { target: { value: 'ana@exemplo.com' } })
    fireEvent.change(screen.getByLabelText(/Celular/), { target: { value: '(44) 99999-8888' } })
    fireEvent.click(screen.getByRole('button', { name: 'Definir Perfis' }))

    const vincular = await screen.findByRole('button', { name: 'Vincular Empresas' })
    // O clique de avançar não pode ter ação padrão: o botão que aparece no lugar é o de envio.
    expect(fireEvent.click(vincular)).toBe(false)

    expect(await screen.findByRole('button', { name: 'Cadastrar' })).toBeTruthy()
    await waitFor(() => expect(screen.getByText(/Selecione as empresas/)).toBeTruthy())
    expect(mocks.mutateAsync).not.toHaveBeenCalled()
    expect(onOpenChange).not.toHaveBeenCalled()
  })

  it('enviar com erro em Geral abre Geral, marca a aba com o ponto e foca o campo (#76)', async () => {
    render(<UserFormDialog open user={null} isSelf={false} onOpenChange={vi.fn()} />)
    fireEvent.mouseDown(await screen.findByRole('tab', { name: 'Empresas e filiais' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Cadastrar' }))

    const geral = screen.getByRole('tab', { name: 'Geral' })
    await waitFor(() => expect(geral.getAttribute('aria-selected')).toBe('true'))
    expect(geral.getAttribute('data-invalid-tab')).toBe('true')
    const nome = screen.getByLabelText(/Nome/)
    expect(nome.getAttribute('aria-invalid')).toBe('true')
    await waitFor(() => expect(document.activeElement).toBe(nome))
    expect(mocks.mutateAsync).not.toHaveBeenCalled()
  })

  it('não avança de Geral sem celular válido e avisa que o login está em desenvolvimento', async () => {
    render(<UserFormDialog open user={null} isSelf={false} onOpenChange={vi.fn()} />)
    expect(await screen.findByText(/O login no CRM \(senha e e-mail de boas-vindas\) está em/)).toBeTruthy()
    fireEvent.change(screen.getByLabelText(/Nome/), { target: { value: 'Ana Souza' } })
    fireEvent.change(screen.getByLabelText(/E-mail/), { target: { value: 'ana@exemplo.com' } })
    fireEvent.change(screen.getByLabelText(/Celular/), { target: { value: '(44) 3222-1111' } })
    fireEvent.click(screen.getByRole('button', { name: 'Definir Perfis' }))

    expect(await screen.findByText('Informe um celular com DDD (WhatsApp)')).toBeTruthy()
    expect(screen.getByRole('tab', { name: 'Geral' }).getAttribute('aria-selected')).toBe('true')
    expect(mocks.mutateAsync).not.toHaveBeenCalled()
  })
})

describe('edição de usuário: cabeçalho com a foto (#298)', () => {
  it('mostra as iniciais (sem foto), nome, e-mail e "Ainda não acessou"', async () => {
    const user = {
      id: 'u2', nome: 'Bruno Lima', email: 'bruno@x.com', ativo: true, telefone: '5544999998888', cargos: [], empresas: [],
      acessoTodasEmpresas: false, ultimoAcesso: null, fotoUrl: '', gerenciavel: true,
    }
    render(<UserFormDialog open user={user} isSelf={false} onOpenChange={vi.fn()} />)
    expect(await screen.findByText('BL')).toBeTruthy()
    expect(screen.getByText('bruno@x.com')).toBeTruthy()
    expect(screen.getByText('Ainda não acessou')).toBeTruthy()
  })
})
