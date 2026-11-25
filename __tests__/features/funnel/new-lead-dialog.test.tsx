/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'

/** Mesmo nome do print da issue #80. */
const LONG_NAME = 'FERNANDO BURGOS FERNANDES DESENVOLVIMENTO DE SOFTWARE LTDA'

const mocks = vi.hoisted(() => ({ clients: [] as Array<Record<string, unknown>> }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))
vi.mock('@/features/companies/hooks/useCompanySlug', () => ({ useCompanySlug: () => 'acme' }))
vi.mock('@/features/funnel/hooks/useFunnelBoard', () => ({ useFunnelBoard: () => ({ board: undefined }) }))
vi.mock('@/features/funnel/hooks/useFunnelMutations', () => ({ useCreateLead: () => ({ mutate: vi.fn(), isPending: false }) }))
vi.mock('@/features/companies/hooks/useCompanyDirectory', () => ({ useCompanyBranches: () => ({ data: [] }) }))
vi.mock('@/features/clients/hooks/useClients', () => ({
  useClients: () => ({ data: { pages: [{ items: mocks.clients }] }, isLoading: false, isError: false, refetch: vi.fn() }),
}))
vi.mock('@/features/clients/components/QuickClientDialog', () => ({ QuickClientDialog: () => null }))

import { NewLeadDialog } from '@/features/funnel/components/new-lead/NewLeadDialog'

const client = (id: string, razaoSocial: string, over: Record<string, unknown> = {}) => ({ id, razaoSocial, nomeFantasia: null, documento: '11222333000181', cidade: 'Curitiba', uf: 'PR', optOut: null, ...over })

beforeEach(() => {
  mocks.clients = [client('c1', 'Bruno Schwartz'), client('c2', LONG_NAME)]
})
afterEach(() => cleanup())

describe('Novo lead com razão social longa (#80)', () => {
  it('a busca da base não corta os campos à esquerda: o seletor contém a largura, o nome corta e "Já no funil" fica inteiro', () => {
    render(<NewLeadDialog etapa="lead" onClose={vi.fn()} inFunnel={new Set(['c1'])} me={{ id: null, nome: null }} canCreateClient />)

    const nome = screen.getByText(LONG_NAME)
    expect(nome.classList.contains('truncate')).toBe(true)
    expect(nome.getAttribute('title')).toBe(LONG_NAME)

    const root = nome.closest('.contain-inline-size')
    expect(root).not.toBeNull()
    expect(root!.classList.contains('min-w-0')).toBe(true)

    expect(screen.getByText('Já no funil').classList.contains('shrink-0')).toBe(true)
  })
})
