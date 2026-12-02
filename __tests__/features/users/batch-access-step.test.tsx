/** @vitest-environment happy-dom */

import React, { useEffect } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useForm } from 'react-hook-form'
import type { BatchCreateInput } from '@/features/users/schemas'

const mocks = vi.hoisted(() => ({ invite: { data: { disponivel: true, motivo: null } as { disponivel: boolean; motivo: string | null } | undefined, isError: false } }))

vi.mock('framer-motion', async () => (await import('../../helpers/framer-motion')).framerMotionMock())
vi.mock('@/features/users/hooks/useUsersAdmin', () => ({
  useAssignableRoles: () => ({
    data: [{ id: 'r1', nome: 'Vendedor', cor: 'azul', descricao: null, permissoes: ['funnel.view'], escopos: ['empresa'], bloqueado: false, motivo: null }],
    isLoading: false,
  }),
  useInviteAvailability: () => mocks.invite,
}))
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ isAdministrator: true }) }))
vi.mock('@/features/companies/hooks/useCompanies', () => ({
  useCompanies: () => ({ data: [] }),
  useBranches: () => ({ data: [], isLoading: false }),
  useRegions: () => ({ data: [], isLoading: false }),
}))

import { BatchAccessStep, describeLink } from '@/features/users/components/batch-create/BatchAccessStep'

afterEach(() => {
  cleanup()
  mocks.invite = { data: { disponivel: true, motivo: null }, isError: false }
})

const formRef: { current: ReturnType<typeof useForm<BatchCreateInput>> | null } = { current: null }
function Harness() {
  const form = useForm<BatchCreateInput>({ defaultValues: { texto: '', cargos: [], empresas: [], acesso: 'convite' } })
  useEffect(() => {
    formRef.current = form
  })
  return <BatchAccessStep form={form} />
}

describe('acessos do convite em lote (resumo + modais)', () => {
  it('perfis escolhidos no modal só valem ao Aplicar; Cancelar descarta o rascunho', async () => {
    render(<Harness />)
    expect(screen.getByText('Nenhum perfil escolhido')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Escolher perfis' }))
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Vendedor' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Aplicar' })).toBeNull())
    expect(screen.getByText('Nenhum perfil escolhido')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Escolher perfis' }))
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Vendedor' }))
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar' }))
    expect(await screen.findByRole('button', { name: 'Alterar perfis' })).toBeTruthy()
    expect(screen.queryByText('Nenhum perfil escolhido')).toBeNull()
  })

  it('ZC-82: acesso por convite (padrão) ou senha temporária; trocar grava no formulário', async () => {
    render(<Harness />)
    expect(screen.getByRole('radio', { name: 'Enviar convite por e-mail' }).getAttribute('aria-checked')).toBe('true')
    expect(screen.getByText(/recebe um e-mail com o link para definir a própria senha/)).toBeTruthy()
    fireEvent.click(screen.getByRole('radio', { name: 'Senha temporária' }))
    await waitFor(() => expect(formRef.current!.getValues('acesso')).toBe('senha'))
    expect(screen.getByText(/senha temporária aleatória/)).toBeTruthy()
  })

  it('ZC-82: convite indisponível desabilita a opção, mostra o motivo e cai em senha temporária', async () => {
    mocks.invite = { data: { disponivel: false, motivo: 'A integração SMTP não tem host configurado.' }, isError: false }
    render(<Harness />)
    expect(screen.getByText('A integração SMTP não tem host configurado.')).toBeTruthy()
    await waitFor(() => expect(formRef.current!.getValues('acesso')).toBe('senha'))
  })

  it('resume cada empresa com regionais e filiais, ou "todas as filiais"', () => {
    expect(describeLink({ companyId: 'c1', filiais: [], regionais: [] }, 'Órbita Pneus')).toBe('Órbita Pneus · todas as filiais')
    expect(describeLink({ companyId: 'c1', filiais: ['f1', 'f2', 'f3'], regionais: ['r1'] }, 'Órbita Pneus')).toBe('Órbita Pneus · 1 regional, 3 filiais')
  })
})
