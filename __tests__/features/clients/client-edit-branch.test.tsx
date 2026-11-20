/** @vitest-environment happy-dom */

import React from 'react'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ClientDetailDto } from '@/features/clients/types'
import { framerMotionMock } from '../../helpers/framer-motion'

const B1 = '111111111111111111111111'
const B2 = '222222222222222222222222'

const mocks = vi.hoisted(() => ({ can: vi.fn(), update: vi.fn(), changeBranch: vi.fn(), calls: [] as string[], fields: [] as unknown[] }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ can: mocks.can }) }))
vi.mock('@/features/companies/hooks/useCompanyDirectory', () => ({
  useCompanyBranches: () => ({ data: [{ id: B1, codigo: 'CVEL', nome: 'Cascavel', uf: 'PR' }, { id: B2, codigo: 'TOL', nome: 'Toledo', uf: 'PR' }] }),
  useCompanyHasBranches: () => ({ data: true, isLoading: false }),
  useCompanyMembers: () => ({ data: [] }),
}))
vi.mock('@/features/clients/hooks/useClientMutations', () => ({
  useCreateClient: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useUpdateClient: () => ({ mutateAsync: mocks.update, isPending: false }),
  useChangeClientBranch: () => ({ mutateAsync: mocks.changeBranch, isPending: false }),
}))
vi.mock('@/features/custom-fields/hooks/useCustomFields', () => ({ useActiveCustomFields: () => ({ data: mocks.fields }) }))
vi.mock('@/features/clients/hooks/useCepLookup', () => ({ useCepLookup: () => ({ lookup: vi.fn(), isLoading: false }) }))
// Select nativo no lugar do Radix (que não abre no jsdom).
vi.mock('@/components/zaturno/select', () => ({
  Select: ({ label, value, onValueChange, disabled, options }: { label: string; value?: string; onValueChange: (value: string) => void; disabled?: boolean; options: { value: string; label: string }[] }) => (
    <select aria-label={label} value={value ?? ''} disabled={disabled} onChange={(event) => onValueChange(event.target.value)}>
      <option value="" />
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  ),
}))

import { ClientFormDialog } from '@/features/clients/components/ClientFormDialog'

const client = {
  id: 'c1', documento: '11222333000181', tipoPessoa: 'pj', razaoSocial: 'Transportes Exemplo', nomeFantasia: null, cidade: 'Cascavel', uf: 'PR',
  filialId: B1, filialNome: 'Cascavel', vendedorId: null, vendedorNome: null, optOut: null, contatoPrincipal: null, contatos: [], memorias: [],
  email: null, endereco: null, campos: {}, externo: null, filialAlteracao: null,
} as unknown as ClientDetailDto

async function renderEdit() {
  render(<ClientFormDialog open onOpenChange={vi.fn()} client={client} />)
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
  // Abas do Radix (Tabs do DS) trocam no mousedown.
  fireEvent.mouseDown(screen.getByRole('tab', { name: 'Sistema' }))
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.calls = []
  mocks.can.mockReturnValue(true)
  mocks.update.mockImplementation(async () => (mocks.calls.push('update'), { id: 'c1' }))
  mocks.changeBranch.mockImplementation(async () => (mocks.calls.push('branch'), { id: 'c1', filialId: B2, filialNome: 'Toledo' }))
})

describe('Editar dados › Sistema: troca de filial com motivo', () => {
  it('trocar a filial mostra o motivo (obrigatório); salva os dados com a filial atual e depois troca a filial', async () => {
    await renderEdit()
    expect(screen.queryByLabelText('Motivo da alteração da filial')).toBeNull()
    fireEvent.change(screen.getByLabelText('Filial'), { target: { value: B2 } })
    const motivo = await screen.findByLabelText('Motivo da alteração da filial')
    const save = screen.getByRole('button', { name: 'Salvar alterações' }) as HTMLButtonElement
    await waitFor(() => expect(save.disabled).toBe(false))

    fireEvent.click(save)
    expect(await screen.findByText(/pelo menos 10 caracteres/)).toBeTruthy()
    expect(mocks.update).not.toHaveBeenCalled()

    fireEvent.change(motivo, { target: { value: 'Passou a comprar em Toledo' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar alterações' }))
    await waitFor(() => expect(mocks.changeBranch).toHaveBeenCalledWith({ filialId: B2, motivo: 'Passou a comprar em Toledo' }))
    expect(mocks.update.mock.calls[0]![0]).toMatchObject({ filialId: B1 })
    expect(mocks.update.mock.calls[0]![0]).not.toHaveProperty('motivoFilial')
    expect(mocks.calls).toEqual(['update', 'branch'])
  })

  it('voltar para a filial original esconde o motivo e salva sem trocar', async () => {
    await renderEdit()
    fireEvent.change(screen.getByLabelText('Filial'), { target: { value: B2 } })
    await screen.findByLabelText('Motivo da alteração da filial')
    fireEvent.change(screen.getByLabelText('Filial'), { target: { value: B1 } })
    await waitFor(() => expect(screen.queryByLabelText('Motivo da alteração da filial')).toBeNull())
  })

  it('sem clients.branch.edit: a filial fica travada', async () => {
    mocks.can.mockReturnValue(false)
    await renderEdit()
    expect((screen.getByLabelText('Filial') as HTMLSelectElement).disabled).toBe(true)
  })
})
