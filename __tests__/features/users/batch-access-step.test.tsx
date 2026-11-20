/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useForm } from 'react-hook-form'
import type { BatchCreateInput } from '@/features/users/schemas'

vi.mock('framer-motion', async () => (await import('../../helpers/framer-motion')).framerMotionMock())
vi.mock('@/features/users/hooks/useUsersAdmin', () => ({
  useAssignableRoles: () => ({
    data: [{ id: 'r1', nome: 'Vendedor', cor: 'azul', descricao: null, permissoes: ['funnel.view'], escopos: ['empresa'], bloqueado: false, motivo: null }],
    isLoading: false,
  }),
}))
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ isAdministrator: true }) }))
vi.mock('@/features/companies/hooks/useCompanies', () => ({
  useCompanies: () => ({ data: [] }),
  useBranches: () => ({ data: [], isLoading: false }),
  useRegions: () => ({ data: [], isLoading: false }),
}))

import { BatchAccessStep, describeLink } from '@/features/users/components/batch-create/BatchAccessStep'

afterEach(cleanup)

function Harness() {
  const form = useForm<BatchCreateInput>({ defaultValues: { texto: '', cargos: [], empresas: [] } })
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

  it('resume cada empresa com regionais e filiais, ou "todas as filiais"', () => {
    expect(describeLink({ companyId: 'c1', filiais: [], regionais: [] }, 'Órbita Pneus')).toBe('Órbita Pneus · todas as filiais')
    expect(describeLink({ companyId: 'c1', filiais: ['f1', 'f2', 'f3'], regionais: ['r1'] }, 'Órbita Pneus')).toBe('Órbita Pneus · 1 regional, 3 filiais')
  })
})
