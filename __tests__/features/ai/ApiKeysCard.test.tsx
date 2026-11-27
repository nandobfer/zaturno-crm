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
const key = (id: string, name: string, active: boolean, billing: Record<string, unknown> = { mode: 'usage' }, billingNotices: string[] = []) => ({ id, name, active, createdAt: at, updatedAt: at, billing, billingNotices })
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

  it('lista as chaves com as em uso marcadas e quantas estão em uso; o segredo nunca aparece', async () => {
    mocks.get.mockResolvedValue(ring([...TWO, key('key_cccccccccccccccccc', 'Terceira', true)]))
    renderCard()
    const list = await screen.findByRole('list', { name: 'Chaves de API do OpenAI' })
    expect(list.querySelectorAll('li')).toHaveLength(3)
    expect(screen.getAllByText('Em uso')).toHaveLength(2)
    expect(screen.getByText(/de 3 em uso/).textContent).toBe('2 de 3 em uso')
    expect(screen.getByRole('button', { name: 'Tirar a chave Principal de uso' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('button', { name: 'Usar a chave Reserva' }).getAttribute('aria-pressed')).toBe('false')
    expect(list.textContent).toContain('Segredo definido · criada em 01/11/2026')
  })

  it('pôr outra chave em uso é otimista (as duas ficam em uso); se falhar, avisa e relê o estado do servidor', async () => {
    mocks.get.mockResolvedValue(ring(TWO))
    let reject: (error: Error) => void = () => undefined
    mocks.patch.mockImplementation(() => new Promise((_, fail) => (reject = fail)))
    renderCard()
    fireEvent.click(await screen.findByRole('button', { name: 'Usar a chave Reserva' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Tirar a chave Reserva de uso' })).toBeTruthy())
    expect(screen.getByRole('button', { name: 'Tirar a chave Principal de uso' })).toBeTruthy()
    expect(mocks.patch).toHaveBeenCalledWith('/ai/providers/openai/keys/key_bbbbbbbbbbbbbbbbbb/selection', { selected: true })
    const reads = mocks.get.mock.calls.length
    reject(new Error('falhou'))
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith('Não foi possível alterar a chave em uso'))
    await waitFor(() => expect(mocks.get.mock.calls.length).toBeGreaterThan(reads))
    expect(await screen.findByRole('button', { name: 'Usar a chave Reserva' })).toBeTruthy()
  })

  it('a última chave em uso não sai de uso nem é removida havendo outras: avisa sem chamar a API', async () => {
    mocks.get.mockResolvedValue(ring(TWO))
    renderCard()
    fireEvent.click(await screen.findByRole('button', { name: 'Tirar a chave Principal de uso' }))
    expect(mocks.toastError).toHaveBeenCalledWith('Esta é a única chave em uso: ponha outra chave em uso antes de tirar esta de uso')
    fireEvent.click(screen.getByRole('button', { name: 'Remover Principal' }))
    expect(mocks.toastError).toHaveBeenLastCalledWith('Esta é a única chave em uso: ponha outra chave em uso antes de removê-la')
    expect(mocks.patch).not.toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: 'Remover chave' })).toBeNull()
  })

  it('pôr e tirar de uso em seguida rodam em série; a falha da primeira não desfaz a segunda e a releitura só vem no fim', async () => {
    mocks.get.mockResolvedValue(ring(TWO))
    const pending: Array<{ resolve: (value: unknown) => void; reject: (error: Error) => void }> = []
    mocks.patch.mockImplementation(() => new Promise((resolve, reject) => pending.push({ resolve, reject })))
    renderCard()
    fireEvent.click(await screen.findByRole('button', { name: 'Usar a chave Reserva' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Tirar a chave Principal de uso' })).toBeTruthy())
    await waitFor(() => expect(pending).toHaveLength(1))
    fireEvent.click(screen.getByRole('button', { name: 'Tirar a chave Principal de uso' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Usar a chave Principal' })).toBeTruthy())
    // Mesmo `scope`: a segunda só vai ao servidor depois que a primeira termina.
    expect(pending).toHaveLength(1)
    const reads = mocks.get.mock.calls.length
    pending[0]!.reject(new Error('falhou'))
    await waitFor(() => expect(pending).toHaveLength(2))
    expect(mocks.patch).toHaveBeenLastCalledWith('/ai/providers/openai/keys/key_aaaaaaaaaaaaaaaaaa/selection', { selected: false })
    expect(mocks.get.mock.calls.length).toBe(reads)
    pending[1]!.resolve(ring(TWO))
    await waitFor(() => expect(mocks.get.mock.calls.length).toBe(reads + 1))
  })

  it('renomear em linha: Enter salva com o nome novo, Esc cancela', async () => {
    mocks.get.mockResolvedValue(ring(TWO))
    mocks.patch.mockResolvedValue(ring(TWO))
    renderCard()
    fireEvent.click(await screen.findByRole('button', { name: 'Renomear Reserva' }))
    const field = screen.getByRole('textbox', { name: 'Nome da chave' }) as HTMLInputElement
    fireEvent.keyDown(field, { key: 'Escape' })
    expect(screen.queryByRole('textbox', { name: 'Nome da chave' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Renomear Reserva' }))
    const again = screen.getByRole('textbox', { name: 'Nome da chave' }) as HTMLInputElement
    fireEvent.change(again, { target: { value: 'Conta Zaturno' } })
    fireEvent.keyDown(again, { key: 'Enter' })
    await waitFor(() => expect(mocks.patch).toHaveBeenCalledWith('/ai/providers/openai/keys/key_bbbbbbbbbbbbbbbbbb', { name: 'Conta Zaturno' }))
  })

  it('substituir segredo pede só o segredo novo', async () => {
    mocks.get.mockResolvedValue(ring(TWO))
    mocks.patch.mockResolvedValue(ring(TWO))
    renderCard()
    fireEvent.click(await screen.findByRole('button', { name: 'Substituir o segredo de Principal' }))
    expect(await screen.findByText('Substituir o segredo de “Principal”')).toBeTruthy()
    expect(screen.queryByLabelText('Nome da chave')).toBeNull()
    fireEvent.change(screen.getByLabelText('Novo segredo'), { target: { value: 'sk-novo' } })
    fireEvent.click(screen.getByRole('button', { name: 'Substituir segredo' }))
    await waitFor(() => expect(mocks.patch).toHaveBeenCalledWith('/ai/providers/openai/keys/key_aaaaaaaaaaaaaaaaaa', { secret: 'sk-novo' }))
  })

  it('erro ao carregar: mensagem com tentar novamente', async () => {
    mocks.get.mockRejectedValueOnce(new Error('falhou')).mockResolvedValue(ring(TWO))
    renderCard()
    expect(await screen.findByText('Não foi possível carregar as chaves')).toBeTruthy()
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

  it('ZC-63: cada chave mostra o plano de cobrança e os avisos; o JEV não tem plano', async () => {
    const sub = { mode: 'subscription', amount: 10, currency: 'USD', renewalDay: 5, iofPercent: 6.38 }
    mocks.get.mockResolvedValue(ring([key('key_aaaaaaaaaaaaaaaaaa', 'Principal', true, sub, ['Ciclo atual (desde 05/11): US$ 1,00 rateado(s) em 3 dia(s) com uso; 2 dia(s) sem uso, ociosidade de US$ 0,67 (não atribuída a nenhum agente).']), TWO[1]!]))
    renderCard()
    const list = await screen.findByRole('list', { name: 'Chaves de API do OpenAI' })
    expect(list.textContent).toContain('Plano: Assinatura')
    expect(list.textContent).toContain('Plano: Pago por uso')
    expect(screen.getByText(/ociosidade de US\$ 0,67/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Plano de cobrança de Principal' })).toBeTruthy()
    cleanup()
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={client}>
        <ApiKeysCard provider="jev" providerName="JEV" readOnly={false} />
      </QueryClientProvider>,
    )
    await screen.findByRole('list', { name: 'Chaves de API do JEV' })
    expect(screen.queryByRole('button', { name: /Plano de cobrança/ })).toBeNull()
    expect(screen.queryByText(/Plano:/)).toBeNull()
  })

  it('ZC-63: o plano de cobrança é salvo pelo PATCH .../billing com o corpo do schema', async () => {
    mocks.get.mockResolvedValue(ring(TWO))
    mocks.patch.mockResolvedValue(ring(TWO))
    renderCard()
    fireEvent.click(await screen.findByRole('button', { name: 'Plano de cobrança de Reserva' }))
    fireEvent.click(await screen.findByRole('radio', { name: 'Créditos' }))
    fireEvent.change(await screen.findByLabelText(/Valor de face/), { target: { value: '300' } })
    fireEvent.change(screen.getByLabelText(/Valor pago/), { target: { value: '0' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar plano' }))
    await waitFor(() =>
      expect(mocks.patch).toHaveBeenCalledWith('/ai/providers/openai/keys/key_bbbbbbbbbbbbbbbbbb/billing', { mode: 'credits', faceValueUsd: 300, paidAmount: 0, paidCurrency: 'USD', startsAt: null, expiresAt: null, exhaustedAt: null }),
    )
    await waitFor(() => expect(mocks.toastSuccess).toHaveBeenCalledWith('Plano de cobrança salvo'))
  })

  it('somente leitura: sem adicionar, alternar o uso, renomear, substituir ou remover', async () => {
    mocks.get.mockResolvedValue(ring(TWO))
    renderCard(true)
    await screen.findByRole('list', { name: 'Chaves de API do OpenAI' })
    expect(screen.queryByRole('button', { name: 'Adicionar chave' })).toBeNull()
    expect(screen.queryByRole('button', { name: /Usar a chave|Tirar a chave/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Remover|Renomear|Substituir|Plano de cobrança/ })).toBeNull()
    expect(screen.getByText('Em uso')).toBeTruthy()
  })
})
