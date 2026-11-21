/** @vitest-environment happy-dom */

import React from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { framerMotionMock } from '../../helpers/framer-motion'

const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn(), toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('sonner', () => ({ toast: mocks.toast }))
vi.mock('@/lib/api', () => ({ api: { get: mocks.get, post: mocks.post, patch: mocks.patch, delete: mocks.delete }, apiErrorMessage: (_e: unknown, fallback: string) => fallback }))

import { MemoryList } from '@/features/ai/components/memories/MemoryList'

const memory = { id: 'm1', texto: 'Não atendemos frota acima de 50 veículos pelo WhatsApp.', resumo: 'Frota acima de 50 fora do WhatsApp', autor: 'Ana', criadaEm: '2026-10-10T10:00:00Z', atualizadaEm: '2026-10-10T10:00:00Z' }

function renderList(props: Partial<React.ComponentProps<typeof MemoryList>> = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <MemoryList source={{ queryKey: ['mem'], basePath: '/ai/memories' }} canEdit emptyTitle="Nenhuma memória" {...props} />
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.get.mockResolvedValue({ data: { success: true, data: [memory] } })
})

describe('MemoryList', () => {
  it('mostra o resumo e expande o texto completo ao clicar', async () => {
    renderList()
    const row = await screen.findByText('Frota acima de 50 fora do WhatsApp')
    expect(screen.queryByText(memory.texto)).toBeNull()
    fireEvent.click(row)
    expect(screen.getByText(memory.texto)).toBeTruthy()
  })

  it('quebra dentro do card o texto expandido sem espaços (#135)', async () => {
    const longa = { ...memory, texto: '1'.repeat(160) }
    mocks.get.mockResolvedValue({ data: { success: true, data: [longa] } })
    renderList()
    fireEvent.click(await screen.findByText('Frota acima de 50 fora do WhatsApp'))
    expect(screen.getByText(longa.texto).classList.contains('break-words')).toBe(true)
  })

  it('cria a memória e mostra o título devolvido pelo Engramind', async () => {
    const created = { ...memory, id: 'm2', texto: 'Use sempre você.', resumo: 'Tratar por você' }
    mocks.post.mockImplementation(async () => {
      mocks.get.mockResolvedValue({ data: { success: true, data: [created, memory] } })
      return { data: { success: true, data: { memoria: created } } }
    })
    renderList()
    await screen.findByText('Frota acima de 50 fora do WhatsApp')
    fireEvent.click(screen.getByRole('button', { name: /Nova memória/ }))
    fireEvent.change(screen.getByLabelText('Nova memória'), { target: { value: 'use sempre você' } })
    await waitFor(() => expect(screen.getByRole('button', { name: /Salvar/ }).hasAttribute('disabled')).toBe(false))
    fireEvent.click(screen.getByRole('button', { name: /Salvar/ }))
    await waitFor(() => expect(mocks.post).toHaveBeenCalledWith('/ai/memories', { texto: 'use sempre você' }))
    expect(await screen.findByText('Tratar por você')).toBeTruthy()
  })

  it('confirma a gravação com toast de sucesso, sem aviso de formatação', async () => {
    mocks.post.mockResolvedValue({ data: { success: true, data: { memoria: { ...memory, id: 'm3' } } } })
    renderList()
    await screen.findByText('Frota acima de 50 fora do WhatsApp')
    fireEvent.click(screen.getByRole('button', { name: /Nova memória/ }))
    fireEvent.change(screen.getByLabelText('Nova memória'), { target: { value: 'outra memória' } })
    await waitFor(() => expect(screen.getByRole('button', { name: /Salvar/ }).hasAttribute('disabled')).toBe(false))
    fireEvent.click(screen.getByRole('button', { name: /Salvar/ }))
    await waitFor(() => expect(mocks.toast.success).toHaveBeenCalledWith('Memória adicionada'))
    expect(mocks.toast.warning).not.toHaveBeenCalled()
  })

  it('somente leitura e só o agente cria (memórias do contato)', async () => {
    renderList({ canEdit: false, canCreate: false })
    await screen.findByText('Frota acima de 50 fora do WhatsApp')
    expect(screen.queryByRole('button', { name: /Nova memória/ })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Editar memória' })).toBeNull()
  })

  it('estado vazio', async () => {
    mocks.get.mockResolvedValue({ data: { success: true, data: [] } })
    renderList()
    expect(await screen.findByText('Nenhuma memória')).toBeTruthy()
  })
})
