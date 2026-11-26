/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'

const mocks = vi.hoisted(() => ({ push: vi.fn() }))

vi.mock('@/features/classificador/hooks/useClassificador', () => ({ useClassificadorStatus: () => ({ data: undefined }), useClassificadorRealtime: () => undefined }))
vi.mock('@/features/classificador/hooks/useClientClassificador', () => ({ useClientClassificador: () => ({ data: undefined }), useClassHistory: () => ({ data: [] }), useClassExplanation: () => ({ data: null }) }))
vi.mock('framer-motion', () => framerMotionMock())
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mocks.push }) }))
vi.mock('@/features/companies/hooks/useCompanySlug', () => ({ useCompanySlug: () => 'acme' }))
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ can: () => true }) }))
vi.mock('@/features/companies/hooks/useCompanyDirectory', () => ({
  useCompanyBranches: () => ({ data: [] }),
  useCompanyMembers: () => ({ data: [] }),
  useCompanyHasBranches: () => ({ data: true }),
}))
vi.mock('@/features/custom-fields/hooks/useCustomFields', () => ({ useActiveCustomFields: () => ({ data: [], isPending: false }) }))
vi.mock('@/features/clients/hooks/useClients', () => ({
  useClients: () => ({
    data: { pages: [{ items: [{ id: 'c1', razaoSocial: 'Fazenda Boa' }], total: 1, fonteClientes: null }] },
    isLoading: false, isError: false, hasNextPage: false, isFetchingNextPage: false, fetchNextPage: vi.fn(), refetch: vi.fn(),
  }),
}))
vi.mock('@/features/clients/components/ClientFilters', () => ({ ClientFilters: () => null, CLIENT_FILTER_SCHEMA: {}, DEFAULT_CLIENT_FILTERS: { busca: '', filial: [], vendedor: [], compras: [], perfil: [], campos: [], classe: [], recompra: [], importancia: [], compraDe: '', compraAte: '' } }))
vi.mock('@/features/clients/components/ClientImportControls', () => ({ ClientImportControls: () => null }))
vi.mock('@/features/clients/hooks/useClientExport', () => ({ useClientExport: () => ({ mutate: vi.fn(), isPending: false }) }))
vi.mock('@/features/clients/components/source-panels/SourceStatusNotice', () => ({ SourceStatusNotice: () => null }))
vi.mock('@/features/clients/components/ClientTable', () => ({
  ClientTable: ({ items, onOpen }: { items: Array<{ id: string; razaoSocial: string }>; onOpen: (client: { id: string }) => void }) => (
    <div>{items.map((item) => <button key={item.id} type="button" onClick={() => onOpen(item)}>{item.razaoSocial}</button>)}</div>
  ),
}))
vi.mock('@/features/clients/components/QuickClientDialog', () => ({
  QuickClientDialog: ({ open, onCreated }: { open: boolean; onCreated: (client: { id: string }) => void }) => (open ? <button type="button" onClick={() => onCreated({ id: 'novo' })}>salvar cadastro</button> : null),
}))
vi.mock('@/features/clients/components/ClientSheet', () => ({ ClientSheet: () => <div>painel lateral</div> }))

import { ClientList } from '@/features/clients/components/ClientList'
import { listReturnHref } from '@/features/layout/utils/list-return'

beforeEach(() => {
  vi.clearAllMocks()
  window.sessionStorage.clear()
  window.history.replaceState(null, '', '/acme/clientes?busca=boa')
})
afterEach(() => cleanup())

describe('lista de clientes abre a página do cliente', () => {
  it('clicar no cliente navega para a página e guarda a busca para a volta (critério 1)', () => {
    render(<ClientList />)
    fireEvent.click(screen.getByRole('button', { name: 'Fazenda Boa' }))
    expect(mocks.push).toHaveBeenCalledWith('/acme/clientes/c1')
    expect(listReturnHref('/acme/clientes')).toBe('/acme/clientes?busca=boa')
    expect(screen.queryByText('painel lateral')).toBeNull()
  })

  it('cadastro rápido leva direto à página do cliente criado', () => {
    render(<ClientList />)
    fireEvent.click(screen.getByRole('button', { name: /Novo cliente/ }))
    fireEvent.click(screen.getByRole('button', { name: 'salvar cadastro' }))
    expect(mocks.push).toHaveBeenCalledWith('/acme/clientes/novo')
  })
})
