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

afterEach(() => {
  cleanup()
  mocks.mutateAsync.mockReset()
})

function fillPasswords(senha: string, confirmar: string) {
  fireEvent.change(screen.getByLabelText(/Senha inicial/), { target: { value: senha } })
  fireEvent.change(screen.getByLabelText(/Confirmar senha/), { target: { value: confirmar } })
}

function fillGeral() {
  fireEvent.change(screen.getByLabelText(/Nome/), { target: { value: 'Ana Souza' } })
  fireEvent.change(screen.getByLabelText(/E-mail/), { target: { value: 'ana@exemplo.com' } })
  fireEvent.change(screen.getByLabelText(/Celular/), { target: { value: '(44) 99999-8888' } })
}

describe('senha inicial no cadastro', () => {
  it('senha curta ou diferente da confirmação não avança de Geral', async () => {
    render(<UserFormDialog open user={null} isSelf={false} onOpenChange={vi.fn()} />)
    await screen.findByLabelText(/Senha inicial/)
    fillGeral()
    fillPasswords('curta', 'curta')
    fireEvent.click(screen.getByRole('button', { name: 'Definir Perfis' }))
    expect(await screen.findByText('A senha precisa ter no mínimo 8 caracteres')).toBeTruthy()

    fillPasswords('S3nhaForte!', 'OutraSenha!')
    fireEvent.click(screen.getByRole('button', { name: 'Definir Perfis' }))
    expect(await screen.findByText('As senhas não conferem.')).toBeTruthy()
    expect(screen.getByRole('tab', { name: 'Geral' }).getAttribute('aria-selected')).toBe('true')
    expect(mocks.mutateAsync).not.toHaveBeenCalled()
  })

  it('cadastrar envia a senha inicial junto com os dados do usuário', async () => {
    mocks.mutateAsync.mockResolvedValue({ id: 'novo' })
    const onOpenChange = vi.fn()
    render(<UserFormDialog open user={null} isSelf={false} onOpenChange={onOpenChange} />)
    await screen.findByLabelText(/Senha inicial/)
    fillGeral()
    fillPasswords('S3nhaForte!', 'S3nhaForte!')
    fireEvent.click(screen.getByRole('button', { name: 'Definir Perfis' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Vincular Empresas' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Cadastrar' }))

    await waitFor(() => expect(mocks.mutateAsync).toHaveBeenCalledTimes(1))
    expect(mocks.mutateAsync.mock.calls[0]![0]).toMatchObject({ email: 'ana@exemplo.com', senha: 'S3nhaForte!', confirmarSenha: 'S3nhaForte!' })
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
  })
})

describe('cadastro de usuário passo a passo', () => {
  it('avançar para "Empresas e filiais" não envia o cadastro nem fecha o diálogo', async () => {
    const onOpenChange = vi.fn()
    render(<UserFormDialog open user={null} isSelf={false} onOpenChange={onOpenChange} />)

    fireEvent.change(await screen.findByLabelText(/Nome/), { target: { value: 'Ana Souza' } })
    fireEvent.change(screen.getByLabelText(/E-mail/), { target: { value: 'ana@exemplo.com' } })
    fireEvent.change(screen.getByLabelText(/Celular/), { target: { value: '(44) 99999-8888' } })
    fillPasswords('S3nhaForte!', 'S3nhaForte!')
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

  it('não avança de Geral sem celular válido e explica que a pessoa entra com o e-mail e a senha inicial', async () => {
    render(<UserFormDialog open user={null} isSelf={false} onOpenChange={vi.fn()} />)
    expect(await screen.findByText(/entra no CRM com o próprio e-mail e a senha inicial/)).toBeTruthy()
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
    // Editar não mexe na senha (troca/redefinição de senha ficam fora desta entrega).
    expect(screen.queryByLabelText(/Senha inicial/)).toBeNull()
  })
})
