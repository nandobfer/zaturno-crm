/** @vitest-environment happy-dom */

import React from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { framerMotionMock } from '../../helpers/framer-motion'

const mocks = vi.hoisted(() => ({ get: vi.fn(), patch: vi.fn(), delete: vi.fn(), can: vi.fn(), toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('sonner', () => ({ toast: mocks.toast }))
vi.mock('@/lib/api', () => ({ api: { get: mocks.get, patch: mocks.patch, delete: mocks.delete }, apiErrorMessage: (_e: unknown, fallback: string) => fallback }))
vi.mock('@/lib/pusher/useCompanyRealtime', () => ({ useCompanyRealtime: vi.fn() }))
vi.mock('@/features/companies/hooks/useCompanySlug', () => ({ useCompanySlug: () => 'acme' }))
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ can: mocks.can }) }))

import { ClientAgentMemories } from '@/features/sales-agent/components/memories/ClientAgentMemories'

const memory = (id: string, resumo: string) => ({ id, texto: `${resumo}.`, resumo, origem: 'agente', autor: 'Agente Atendente', criadaEm: '2026-10-20T10:00:00Z', atualizadaEm: '2026-10-20T10:00:00Z' })

function renderBlock() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <ClientAgentMemories clientId="cl1" />
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.can.mockReturnValue(true)
  mocks.get.mockResolvedValue({ data: { success: true, data: [memory('m1', 'Hilux 2020 para trabalho'), memory('m2', 'Prefere Michelin'), memory('m3', 'Entrega em Pato Branco')] } })
})

describe('Memórias do agente na ficha (DEF-13)', () => {
  it('mostra as memórias criadas pelo agente nos contatos do cliente, com o contador', async () => {
    renderBlock()
    expect(await screen.findByText('Hilux 2020 para trabalho')).toBeTruthy()
    expect(screen.getByText('Memórias do agente')).toBeTruthy()
    expect(screen.getByText('3 ativas')).toBeTruthy()
    expect(mocks.get).toHaveBeenCalledWith('/acme/clients/cl1/contact-memories')
    expect(mocks.can).toHaveBeenCalledWith('conversations.contact_memories')
  })

  it('com a permissão, edita e exclui', async () => {
    mocks.delete.mockResolvedValue({})
    renderBlock()
    await screen.findByText('Prefere Michelin')
    fireEvent.click(screen.getAllByRole('button', { name: 'Excluir memória' })[1]!)
    await waitFor(() => expect(screen.getByText('Excluir memória?')).toBeTruthy())
    const confirm = screen.getAllByRole('button', { name: 'Excluir memória' })
    fireEvent.click(confirm[confirm.length - 1]!)
    await waitFor(() => expect(mocks.delete).toHaveBeenCalledWith('/acme/clients/cl1/contact-memories/m2'))
  })

  it('sem a permissão, só lê', async () => {
    mocks.can.mockReturnValue(false)
    renderBlock()
    await screen.findByText('Prefere Michelin')
    expect(screen.queryByRole('button', { name: 'Editar memória' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Excluir memória' })).toBeNull()
  })

  it('sem memórias do agente, o bloco não aparece', async () => {
    mocks.get.mockResolvedValue({ data: { success: true, data: [] } })
    const { container } = renderBlock()
    await waitFor(() => expect(mocks.get).toHaveBeenCalled())
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(screen.queryByText('Memórias do agente')).toBeNull()
    expect(container.querySelector('[data-section="agent-memories"]')).toBeNull()
  })
})
