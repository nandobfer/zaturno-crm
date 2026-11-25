/** @vitest-environment happy-dom */

import React from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { framerMotionMock } from '../../helpers/framer-motion'

const mocks = vi.hoisted(() => ({ admin: vi.fn(), save: vi.fn() }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('@/features/company-plan/hooks/useCompanyPlan', () => ({
  useCompanyPlanAdmin: () => mocks.admin(),
  useSetCompanyPlan: () => ({ mutateAsync: mocks.save, isPending: false }),
}))

import { CompanyPlanCard } from '@/features/company-plan/components/CompanyPlanCard'

const data = (over: Record<string, unknown> = {}) => ({
  escolhidoId: null,
  cobranca: 'mensal',
  vigente: { id: 'lua', nome: 'Lua' },
  desde: '2026-11-22T15:00:00.000Z',
  descontinuadoAte: null,
  opcoes: [{ id: 'lua', nome: 'Lua', ativo: true }, { id: 'terra', nome: 'Terra', ativo: true }],
  gastoWhatsApp: { limite: null, usado: null },
  ...over,
})

beforeEach(() => {
  mocks.admin.mockReturnValue({ data: data(), isLoading: false, isError: false, refetch: vi.fn() })
  mocks.save.mockResolvedValue(data({ escolhidoId: 'terra', cobranca: 'anual' }))
  window.matchMedia = ((query: string) => ({ matches: false, media: query, onchange: null, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false })) as unknown as typeof window.matchMedia
})
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('ZC-45: gasto com WhatsApp no card do plano', () => {
  it('mostra o gasto do ciclo e o limite do plano, ou "ilimitado"', () => {
    mocks.admin.mockReturnValue({ data: data({ gastoWhatsApp: { limite: 500, usado: 123.45 } }), isLoading: false, isError: false, refetch: vi.fn() })
    const { unmount } = render(<CompanyPlanCard companyId="c1" canEdit />)
    expect(screen.getByTestId('company-plan-whatsapp-spend').textContent?.replace(/\s/g, ' ')).toBe('Gasto com WhatsApp no ciclo: R$ 123,45 de R$ 500,00')
    unmount()
    mocks.admin.mockReturnValue({ data: data({ gastoWhatsApp: { limite: null, usado: 0 } }), isLoading: false, isError: false, refetch: vi.fn() })
    render(<CompanyPlanCard companyId="c1" canEdit />)
    expect(screen.getByTestId('company-plan-whatsapp-spend').textContent).toContain('(ilimitado)')
  })
})

describe('plano da empresa na administração (ZC-12)', () => {
  it('seguindo o padrão: mostra o plano em vigor e "Plano padrão", sem a cobrança', () => {
    render(<CompanyPlanCard companyId="c1" canEdit />)
    expect(screen.getByText(/Em vigor:/).textContent).toContain('Lua')
    expect(screen.getByText(/desde 22\/11\/2026/)).toBeTruthy()
    expect(screen.queryByRole('radiogroup', { name: 'Cobrança' })).toBeNull()
  })

  it('plano específico com a cobrança Anual: confirma antes (o ciclo recomeça) e grava', async () => {
    mocks.admin.mockReturnValue({ data: data({ escolhidoId: 'terra', cobranca: 'mensal', vigente: { id: 'terra', nome: 'Terra' } }), isLoading: false, isError: false, refetch: vi.fn() })
    render(<CompanyPlanCard companyId="c1" canEdit />)
    fireEvent.click(screen.getByRole('radio', { name: 'Anual' }))
    fireEvent.click(screen.getByRole('button', { name: 'Salvar plano' }))
    expect(await screen.findByText('O ciclo da empresa recomeça agora e o consumo do mês e do dia volta a zero.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Alterar plano' }))
    await waitFor(() => expect(mocks.save).toHaveBeenCalledWith({ planoId: 'terra', cobranca: 'anual' }))
  })

  it('sem "Alterar plano da empresa": só leitura, sem salvar', () => {
    mocks.admin.mockReturnValue({ data: data({ escolhidoId: 'terra', vigente: { id: 'terra', nome: 'Terra' } }), isLoading: false, isError: false, refetch: vi.fn() })
    render(<CompanyPlanCard companyId="c1" canEdit={false} />)
    expect(screen.queryByRole('button', { name: 'Salvar plano' })).toBeNull()
    expect(screen.getByRole('radio', { name: 'Mensal' }).hasAttribute('disabled')).toBe(true)
  })
})
