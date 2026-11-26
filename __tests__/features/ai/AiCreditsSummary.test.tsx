/** @vitest-environment happy-dom */

import React from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { framerMotionMock } from '../../helpers/framer-motion'

const mocks = vi.hoisted(() => ({ get: vi.fn() }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('@/lib/api', () => ({ api: { get: mocks.get }, apiErrorMessage: (_e: unknown, fallback: string) => fallback }))

import { AiCreditsSummary, creditsPartialMessage } from '@/features/ai/components/provider/AiCreditsSummary'
import { removeApiKeyMessage } from '@/features/ai/components/api-keys/RemoveApiKeyDialog'

const credits = (keys: { total: number; ok: number; failures: { name: string; message: string }[] }) => ({ data: { success: true, data: { balance: 15.5, totalUsed: 3, keys } } })

function renderSummary() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <AiCreditsSummary provider="vercel-gateway" />
    </QueryClientProvider>,
  )
}

beforeEach(() => vi.clearAllMocks())
afterEach(cleanup)

describe('créditos somados entre as chaves (Vercel AI Gateway)', () => {
  it('todas responderam: mostra a soma, sem aviso de soma parcial', async () => {
    mocks.get.mockResolvedValue(credits({ total: 2, ok: 2, failures: [] }))
    renderSummary()
    expect(await screen.findByText('Soma de todas as chaves cadastradas. Duas chaves do mesmo time da Vercel contam o mesmo saldo duas vezes.')).toBeTruthy()
    expect(screen.queryByText('Soma parcial')).toBeNull()
  })

  it('uma chave falhou: aviso com quantas responderam e o motivo da que falhou', async () => {
    mocks.get.mockResolvedValue(credits({ total: 2, ok: 1, failures: [{ name: 'Time B', message: 'chave recusada' }] }))
    renderSummary()
    expect(await screen.findByText('Soma parcial')).toBeTruthy()
    expect(screen.getByText('1 de 2 chaves responderam; falhou: “Time B” (chave recusada)')).toBeTruthy()
  })

  it('mensagem de soma parcial lista cada chave que falhou', () => {
    expect(creditsPartialMessage({ total: 3, ok: 1, failures: [{ name: 'A', message: 'x' }, { name: 'B', message: 'y' }] })).toBe('1 de 3 chaves responderam; falhou: “A” (x), “B” (y)')
  })
})

describe('confirmação de remoção da chave', () => {
  const key = (active: boolean) => ({ id: 'key_aaaaaaaaaaaaaaaaaa', name: 'Pessoal', active, createdAt: '', updatedAt: '' })

  it('única chave: o provedor volta ao .env ou fica "Não configurado"; em uso com outras: sai do rodízio; fora de uso: só o segredo', () => {
    expect(removeApiKeyMessage(key(true), 'OpenAI', true)).toContain('É a única chave do OpenAI')
    expect(removeApiKeyMessage(key(true), 'OpenAI', false)).toContain('A chave sai do rodízio')
    expect(removeApiKeyMessage(key(false), 'OpenAI', false)).toMatch(/^O segredo é apagado e não dá para desfazer\. O consumo já registrado/)
  })
})
