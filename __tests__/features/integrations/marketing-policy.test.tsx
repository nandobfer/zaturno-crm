/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

const mocks = vi.hoisted(() => ({ preview: vi.fn(), save: vi.fn() }))
const PRAZOS = { validadeAutorizacao: 365, retencaoEvidencias: 90, retencaoJornada: 365, retencaoComprovantes: 1825 }

vi.mock('framer-motion', async () => (await import('../../helpers/framer-motion')).framerMotionMock())
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('@/features/marketing/hooks/useMarketingPolicy', () => ({
  useMarketingPolicy: () => ({ isLoading: false, isError: false, data: { versao: 2, prazos: PRAZOS, pendente: false, updatedAt: null } }),
  usePreviewMarketingPolicy: () => ({ isPending: false, mutateAsync: mocks.preview }),
  useSaveMarketingPolicy: () => ({ isPending: false, mutateAsync: mocks.save }),
}))

import { MarketingPolicyCard } from '@/features/integrations/components/marketing/MarketingPolicyCard'

const change = (value: string) => fireEvent.change(screen.getByLabelText(/Retenção das evidências/), { target: { value } })
const submit = async () => {
  const button = screen.getByRole('button', { name: 'Salvar prazos' }) as HTMLButtonElement
  await waitFor(() => expect(button.disabled).toBe(false))
  fireEvent.click(button)
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.save.mockResolvedValue({})
})
afterEach(() => cleanup())

describe('prazos globais de Marketing', () => {
  it('redução: mostra o impacto e só grava, com a confirmação devolvida, depois de confirmar', async () => {
    mocks.preview.mockResolvedValue({ versao: 2, exigeConfirmacao: true, confirmacao: 'c'.repeat(64), estimativaDisponivel: false, itens: [{ campo: 'retencaoEvidencias', de: 90, para: 60, reducao: true, afetados: 12, vencidos: null }] })
    render(<MarketingPolicyCard readOnly={false} />)
    change('60')
    await submit()
    expect(await screen.findByText('Reduzir prazos de Marketing?')).toBeTruthy()
    expect(screen.getByText(/Registros afetados: 12 · passam a estar vencidos: não apurado/)).toBeTruthy()
    expect(screen.getByText(/Não foi possível estimar todo o impacto/)).toBeTruthy()
    expect(mocks.save).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar redução' }))
    await waitFor(() => expect(mocks.save).toHaveBeenCalledWith({ versao: 2, prazos: { ...PRAZOS, retencaoEvidencias: 60 }, confirmacao: 'c'.repeat(64) }))
  })

  it('ampliação grava direto; valor inválido não sai da tela', async () => {
    mocks.preview.mockResolvedValue({ versao: 2, exigeConfirmacao: false, confirmacao: 'x', estimativaDisponivel: true, itens: [] })
    render(<MarketingPolicyCard readOnly={false} />)
    change('0')
    await submit()
    await waitFor(() => expect(screen.getByLabelText(/Retenção das evidências/).getAttribute('aria-invalid')).toBe('true'))
    expect(mocks.preview).not.toHaveBeenCalled()
    change('120')
    await submit()
    await waitFor(() => expect(mocks.save).toHaveBeenCalledWith({ versao: 2, prazos: { ...PRAZOS, retencaoEvidencias: 120 } }))
  })

  it('só leitura: sem botão de salvar', () => {
    render(<MarketingPolicyCard readOnly />)
    expect(screen.queryByRole('button', { name: 'Salvar prazos' })).toBeNull()
  })
})
