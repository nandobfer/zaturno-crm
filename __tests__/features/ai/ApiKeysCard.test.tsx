/** @vitest-environment happy-dom */

import React from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { framerMotionMock } from '../../helpers/framer-motion'

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  patch: vi.fn(),
  delete: vi.fn(),
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
}))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('sonner', () => ({ toast: { error: mocks.toastError, success: mocks.toastSuccess } }))
vi.mock('@/lib/api', () => ({ api: { get: mocks.get, post: mocks.post, patch: mocks.patch, delete: mocks.delete }, apiErrorMessage: (_e: unknown, fallback: string) => fallback }))
vi.mock('@/lib/pusher/client', () => ({ isPusherClientAvailable: () => false, acquireChannel: vi.fn(), releaseChannel: vi.fn() }))

import { ApiKeysCard } from '@/features/ai/components/api-keys/ApiKeysCard'

const at = '2026-11-01T10:00:00.000Z'
const key = (id: string, name: string, active: boolean) => ({ id, name, active, createdAt: at, updatedAt: at })
const ring = (keys: ReturnType<typeof key>[], usingEnvKey = false) => ({ data: { success: true, data: { keys, usingEnvKey } } })
const TWO = [key('key_aaaaaaaaaaaaaaaaaa', 'Principal', true), key('key_bbbbbbbbbbbbbbbbbb', 'Reserva', false)]

function renderCard(readOnly = false) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <ApiKeysCard provider="openai" providerName="OpenAI" readOnly={readOnly} />
    </QueryClientProvider>,
  )
}

beforeEach(() => vi.clearAllMocks())
afterEach(cleanup)

describe('ApiKeysCard', () => {
  it('carregando mostra o esqueleto; vazio explica que o provedor fica "Não configurado"', async () => {
    mocks.get.mockResolvedValue(ring([]))
    renderCard()
    expect(screen.getByRole('status', { name: 'Carregando chaves de API' })).toBeTruthy()
    expect(await screen.findByText('Nenhuma chave de API')).toBeTruthy()
    expect(screen.getByText('Sem chave em uso o OpenAI fica "Não configurado".')).toBeTruthy()
  })

  it('chaveiro vazio com chave do .env avisa a origem', async () => {
    mocks.get.mockResolvedValue(ring([], true))
    renderCard()
    expect(await screen.findByText(/está usando a chave do arquivo .env do servidor/)).toBeTruthy()
  })

  it('lista as chaves com a em uso marcada; o segredo nunca aparece', async () => {
    mocks.get.mockResolvedValue(ring(TWO))
    renderCard()
    const list = await screen.findByRole('list', { name: 'Chaves de API do OpenAI' })
    expect(list.querySelectorAll('li')).toHaveLength(2)
    expect(screen.getByText('Em uso')).toBeTruthy()
    expect(screen.getAllByRole('button', { name: 'Usar esta chave' })).toHaveLength(1)
    // A em uso, com outras cadastradas, não pode ser removida.
    expect((screen.getByRole('button', { name: /Principal está em uso/ }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('usar outra chave é otimista; se falhar, avisa e relê o estado do servidor', async () => {
    mocks.get.mockResolvedValue(ring(TWO))
    let reject: (error: Error) => void = () => undefined
    mocks.post.mockImplementation(() => new Promise((_, fail) => (reject = fail)))
    renderCard()
    fireEvent.click(await screen.findByRole('button', { name: 'Usar esta chave' }))
    await waitFor(() => expect(screen.getByRole('listitem', { name: 'Chave Reserva (em uso)' })).toBeTruthy())
    expect(mocks.post).toHaveBeenCalledWith('/ai/providers/openai/keys/key_bbbbbbbbbbbbbbbbbb/activate')
    const reads = mocks.get.mock.calls.length
    reject(new Error('falhou'))
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith('Não foi possível trocar a chave em uso'))
    await waitFor(() => expect(mocks.get.mock.calls.length).toBeGreaterThan(reads))
    expect(await screen.findByRole('listitem', { name: 'Chave Principal (em uso)' })).toBeTruthy()
  })

  it('trocas simultâneas: a falha da primeira não desfaz a segunda e a releitura só vem quando a última termina', async () => {
    mocks.get.mockResolvedValue(ring(TWO))
    const pending: Array<{ resolve: (value: unknown) => void; reject: (error: Error) => void }> = []
    mocks.post.mockImplementation(() => new Promise((resolve, reject) => pending.push({ resolve, reject })))
    renderCard()
    fireEvent.click(await screen.findByRole('button', { name: 'Usar esta chave' }))
    await waitFor(() => expect(screen.getByRole('listitem', { name: 'Chave Reserva (em uso)' })).toBeTruthy())
    fireEvent.click(screen.getByRole('button', { name: 'Usar esta chave' }))
    await waitFor(() => expect(pending).toHaveLength(2))
    const reads = mocks.get.mock.calls.length
    pending[0]!.reject(new Error('falhou'))
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalled())
    expect(mocks.get.mock.calls.length).toBe(reads)
    expect(screen.getByRole('listitem', { name: 'Chave Principal (em uso)' })).toBeTruthy()
    pending[1]!.resolve(ring(TWO))
    await waitFor(() => expect(mocks.get.mock.calls.length).toBe(reads + 1))
  })

  it('remover pede confirmação antes de apagar', async () => {
    mocks.get.mockResolvedValue(ring(TWO))
    mocks.delete.mockResolvedValue(ring([TWO[0]!]))
    renderCard()
    fireEvent.click(await screen.findByRole('button', { name: 'Remover Reserva' }))
    expect(mocks.delete).not.toHaveBeenCalled()
    fireEvent.click(await screen.findByRole('button', { name: 'Remover chave' }))
    await waitFor(() => expect(mocks.delete).toHaveBeenCalledWith('/ai/providers/openai/keys/key_bbbbbbbbbbbbbbbbbb'))
  })

  it('somente leitura: sem adicionar, usar, editar ou remover', async () => {
    mocks.get.mockResolvedValue(ring(TWO))
    renderCard(true)
    await screen.findByRole('list', { name: 'Chaves de API do OpenAI' })
    expect(screen.queryByRole('button', { name: 'Adicionar chave' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Usar esta chave' })).toBeNull()
    expect(screen.queryByRole('button', { name: /Remover/ })).toBeNull()
  })
})
