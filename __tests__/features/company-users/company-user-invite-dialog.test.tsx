/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

const mocks = vi.hoisted(() => ({
  lookup: vi.fn(),
  link: vi.fn(),
  create: vi.fn(),
  // ZC-82: os casos de senha inicial rodam com o convite indisponível.
  optionsError: false,
  convite: { disponivel: false, motivo: 'O convite por e-mail está desligado em Integrações › Autenticação.' } as { disponivel: boolean; motivo: string | null },
}))
const ROLE = 'a00000000000000000000005'

vi.mock('framer-motion', async () => (await import('../../helpers/framer-motion')).framerMotionMock())
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ isAdministrator: false }) }))
vi.mock('@/features/company-users/hooks/useCompanyUsers', () => ({
  useCompanyUserOptions: () => ({
    isError: mocks.optionsError,
    data: mocks.optionsError ? undefined : { roles: [{ id: ROLE, nome: 'Vendedor', cor: 'azul', descricao: null, permissoes: [], escopos: ['empresa'], bloqueado: false, motivo: null }], branches: [], regions: [], convite: mocks.convite },
    isLoading: false,
  }),
  useLookupCompanyUser: () => ({ mutateAsync: mocks.lookup, isPending: false }),
  useLinkCompanyUser: () => ({ mutateAsync: mocks.link, isPending: false }),
  useCreateCompanyUser: () => ({ mutateAsync: mocks.create, isPending: false }),
}))

import { CompanyUserInviteDialog } from '@/features/company-users/components/CompanyUserInviteDialog'

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  mocks.convite = { disponivel: false, motivo: 'O convite por e-mail está desligado em Integrações › Autenticação.' }
  mocks.optionsError = false
})

async function search(email: string) {
  fireEvent.change(await screen.findByLabelText(/E-mail/), { target: { value: email } })
  fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))
}

const pickRole = () => fireEvent.click(screen.getByRole('checkbox', { name: 'Vendedor' }))

describe('convidar por e-mail (ZC-17)', () => {
  it('e-mail sem conta: abre o cadastro com o e-mail preenchido e travado; o envio leva e-mail, perfis e senha', async () => {
    mocks.lookup.mockResolvedValue({ existe: false, nome: null, jaVinculado: false, gerenciavel: true, id: null })
    mocks.create.mockResolvedValue({ id: 'novo', nome: 'Bia' })
    const onOpenChange = vi.fn()
    render(<CompanyUserInviteDialog open onOpenChange={onOpenChange} onEditLinked={vi.fn()} />)
    await search('bia@x.com')

    await screen.findByLabelText(/Senha inicial/)
    const email = screen.getByLabelText(/E-mail/) as HTMLInputElement
    expect(email.value).toBe('bia@x.com')
    expect(email.disabled || email.readOnly).toBe(true)

    fireEvent.change(screen.getByLabelText(/Nome/), { target: { value: 'Bia Souza' } })
    fireEvent.change(screen.getByLabelText(/Celular/), { target: { value: '(44) 99999-8888' } })
    fireEvent.change(screen.getByLabelText(/Senha inicial/), { target: { value: 'S3nhaForte!' } })
    fireEvent.change(screen.getByLabelText(/Confirmar senha/), { target: { value: 'S3nhaForte!' } })
    pickRole()
    fireEvent.click(screen.getByRole('button', { name: 'Cadastrar' }))

    await waitFor(() => expect(mocks.create).toHaveBeenCalled())
    expect(mocks.create.mock.calls[0]![0]).toMatchObject({ email: 'bia@x.com', nome: 'Bia Souza', cargos: [ROLE], senha: 'S3nhaForte!', telefone: '5544999998888' })
    expect(mocks.link).not.toHaveBeenCalled()
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
  })

  it('ZC-82: com o convite disponível, cadastra sem senha e o envio leva `acesso: convite`', async () => {
    mocks.convite = { disponivel: true, motivo: null }
    mocks.lookup.mockResolvedValue({ existe: false, nome: null, jaVinculado: false, gerenciavel: true, id: null })
    mocks.create.mockResolvedValue({ id: 'novo', nome: 'Bia', convite: { enviado: true, motivo: null } })
    render(<CompanyUserInviteDialog open onOpenChange={vi.fn()} onEditLinked={vi.fn()} />)
    await search('bia@x.com')
    expect((await screen.findByRole('radio', { name: 'Enviar convite por e-mail' })).getAttribute('aria-checked')).toBe('true')
    expect(screen.queryByLabelText(/Senha inicial/)).toBeNull()
    fireEvent.change(screen.getByLabelText(/Nome/), { target: { value: 'Bia Souza' } })
    fireEvent.change(screen.getByLabelText(/Celular/), { target: { value: '(44) 99999-8888' } })
    pickRole()
    fireEvent.click(screen.getByRole('button', { name: 'Cadastrar' }))
    await waitFor(() => expect(mocks.create).toHaveBeenCalled())
    expect(mocks.create.mock.calls[0]![0]).toMatchObject({ email: 'bia@x.com', acesso: 'convite', senha: '', confirmarSenha: '' })
  })

  it('ZC-82: convite indisponível mostra o motivo e exige a senha inicial', async () => {
    mocks.lookup.mockResolvedValue({ existe: false, nome: null, jaVinculado: false, gerenciavel: true, id: null })
    render(<CompanyUserInviteDialog open onOpenChange={vi.fn()} onEditLinked={vi.fn()} />)
    await search('bia@x.com')
    expect(await screen.findByText('O convite por e-mail está desligado em Integrações › Autenticação.')).toBeTruthy()
    expect(await screen.findByLabelText(/Senha inicial/)).toBeTruthy()
  })

  it('ZC-82: falha ao carregar as opções mostra o aviso e cai na senha inicial (não fica preso no convite)', async () => {
    mocks.optionsError = true
    mocks.lookup.mockResolvedValue({ existe: false, nome: null, jaVinculado: false, gerenciavel: true, id: null })
    render(<CompanyUserInviteDialog open onOpenChange={vi.fn()} onEditLinked={vi.fn()} />)
    await search('bia@x.com')
    expect(await screen.findByText(/Não foi possível conferir o convite por e-mail agora/)).toBeTruthy()
    expect(await screen.findByLabelText(/Senha inicial/)).toBeTruthy()
    expect(screen.getByRole('radio', { name: 'Definir senha inicial' }).getAttribute('aria-checked')).toBe('true')
  })

  it('cadastro sem perfil não envia (o mesmo schema da API exige ao menos um)', async () => {
    mocks.lookup.mockResolvedValue({ existe: false, nome: null, jaVinculado: false, gerenciavel: true, id: null })
    render(<CompanyUserInviteDialog open onOpenChange={vi.fn()} onEditLinked={vi.fn()} />)
    await search('bia@x.com')
    await screen.findByLabelText(/Senha inicial/)
    fireEvent.click(screen.getByRole('button', { name: 'Cadastrar' }))
    expect(await screen.findByText('Escolha ao menos um perfil')).toBeTruthy()
    expect(mocks.create).not.toHaveBeenCalled()
  })

  it('e-mail com conta: abre o vínculo e "Vincular à empresa" chama o vínculo com o e-mail e os perfis', async () => {
    mocks.lookup.mockResolvedValue({ existe: true, nome: 'Ana', jaVinculado: false, gerenciavel: true, id: null })
    mocks.link.mockResolvedValue({ status: 'linked', user: { nome: 'Ana' } })
    render(<CompanyUserInviteDialog open onOpenChange={vi.fn()} onEditLinked={vi.fn()} />)
    await search('ana@x.com')
    expect(await screen.findByText(/Ana \(ana@x.com\) já tem conta/)).toBeTruthy()
    expect(screen.queryByLabelText(/Senha inicial/)).toBeNull()
    pickRole()
    fireEvent.click(screen.getByRole('button', { name: 'Vincular à empresa' }))
    await waitFor(() => expect(mocks.link).toHaveBeenCalledWith({ email: 'ana@x.com', cargos: [ROLE], filiais: [], regionais: [] }))
    expect(mocks.create).not.toHaveBeenCalled()
  })

  it('já vinculado: "Editar vínculo" leva ao vínculo de quem já é da empresa', async () => {
    mocks.lookup.mockResolvedValue({ existe: true, nome: 'Ana', jaVinculado: true, gerenciavel: true, id: 'u1' })
    const onEditLinked = vi.fn()
    render(<CompanyUserInviteDialog open onOpenChange={vi.fn()} onEditLinked={onEditLinked} />)
    await search('ana@x.com')
    fireEvent.click(await screen.findByRole('button', { name: 'Editar vínculo' }))
    expect(onEditLinked).toHaveBeenCalledWith('u1')
  })

  it('fechar e reabrir volta ao passo do e-mail, vazio', async () => {
    mocks.lookup.mockResolvedValue({ existe: false, nome: null, jaVinculado: false, gerenciavel: true, id: null })
    const { rerender } = render(<CompanyUserInviteDialog open onOpenChange={vi.fn()} onEditLinked={vi.fn()} />)
    await search('bia@x.com')
    await screen.findByLabelText(/Senha inicial/)
    rerender(<CompanyUserInviteDialog open={false} onOpenChange={vi.fn()} onEditLinked={vi.fn()} />)
    rerender(<CompanyUserInviteDialog open onOpenChange={vi.fn()} onEditLinked={vi.fn()} />)
    const email = (await screen.findByLabelText(/E-mail/)) as HTMLInputElement
    expect(email.value).toBe('')
    expect(screen.getByRole('button', { name: 'Continuar' })).toBeTruthy()
    expect(screen.queryByLabelText(/Senha inicial/)).toBeNull()
  })
})
