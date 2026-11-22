/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'

const mocks = vi.hoisted(() => ({ mutateAsync: vi.fn(), replace: vi.fn(), canEdit: true }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: mocks.replace }), useParams: () => ({ slug: 'orbita' }), usePathname: () => '/orbita/empresa' }))
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ can: () => mocks.canEdit }) }))
vi.mock('@/features/layout/components/PageHeader', () => ({ PageHeader: ({ title }: { title: string }) => <h1>{title}</h1> }))
vi.mock('@/features/companies/hooks/useCompanies', () => ({
  useOwnCompany: () => ({ data: { id: 'c1', nome: 'Órbita Pneus', slug: 'orbita', ativa: true }, isLoading: false, isError: false }),
  useSaveOwnCompany: () => ({ mutateAsync: mocks.mutateAsync, isPending: false }),
}))

import { CompanyDataPage } from '@/features/companies/components/CompanyDataPage'

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  mocks.canEdit = true
})

describe('Cadastros › Empresa (ZC-17)', () => {
  it('mesmo formulário, sem "Empresa ativa"; salvar envia só nome e identificador', async () => {
    mocks.mutateAsync.mockResolvedValue({ id: 'c1', slug: 'orbita' })
    render(<CompanyDataPage />)
    expect(screen.queryByText('Empresa ativa')).toBeNull()
    fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'Órbita Pneus SA' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(mocks.mutateAsync).toHaveBeenCalledWith({ nome: 'Órbita Pneus SA', slug: 'orbita' }))
    expect(mocks.replace).not.toHaveBeenCalled()
  })

  it('trocar o identificador pede confirmação e leva ao endereço novo', async () => {
    mocks.mutateAsync.mockResolvedValue({ id: 'c1', slug: 'orbita-nova' })
    render(<CompanyDataPage />)
    fireEvent.change(screen.getByLabelText('Identificador na URL'), { target: { value: 'orbita-nova' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    const confirm = await screen.findByRole('button', { name: 'Trocar endereço' })
    expect(mocks.mutateAsync).not.toHaveBeenCalled()
    fireEvent.click(confirm)
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith('/orbita-nova/empresa'))
    expect(mocks.mutateAsync).toHaveBeenCalledWith({ nome: 'Órbita Pneus', slug: 'orbita-nova' })
  })

  it('sem company.data.edit: só leitura, sem Salvar', () => {
    mocks.canEdit = false
    render(<CompanyDataPage />)
    expect(screen.queryByRole('button', { name: 'Salvar' })).toBeNull()
  })
})
