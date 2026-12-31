/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

const mocks = vi.hoisted(() => ({ data: {} as Record<string, unknown>, save: vi.fn(), can: true }))

vi.mock('framer-motion', async () => (await import('../../helpers/framer-motion')).framerMotionMock())
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ can: () => mocks.can }) }))
vi.mock('@/features/marketing/hooks/useMarketing', () => ({
  useMarketingRealtime: vi.fn(),
  useMarketingSettings: () => ({ isLoading: false, isError: false, data: mocks.data }),
  useSaveMarketingSettings: () => ({ isPending: false, mutate: mocks.save, mutateAsync: mocks.save }),
}))

import { MarketingSettingsTab } from '@/features/marketing/components/settings/MarketingSettingsTab'

const TEXT = 'Autoriza o uso da origem do anúncio para entender como nos conheceu?'
const base = {
  versao: 3,
  ativo: false,
  finalidades: ['atribuicao'],
  textos: { atribuicao: { versao: 1, texto: TEXT } },
  historicoTextos: [],
  plano: { available: true, reason: null },
  prazos: { validadeAutorizacao: 365, retencaoEvidencias: 90, retencaoJornada: 365, retencaoComprovantes: 1825 },
  numerosCompartilhados: 0,
}
const mainSwitch = () => screen.getByRole('switch', { name: /Origem publicitária dos leads/ }) as HTMLButtonElement

beforeEach(() => {
  vi.clearAllMocks()
  mocks.can = true
  mocks.data = base
})
afterEach(() => cleanup())

describe('Configurações › Marketing', () => {
  it('liga o módulo pela tela, com a versão lida', () => {
    render(<MarketingSettingsTab />)
    fireEvent.click(mainSwitch())
    expect(mocks.save).toHaveBeenCalledWith({ versao: 3, ativo: true }, expect.anything())
  })

  it('plano sem Marketing trava ligar, mas nunca desligar', () => {
    mocks.data = { ...base, plano: { available: false, reason: 'O plano não inclui Marketing.' } }
    const view = render(<MarketingSettingsTab />)
    expect(screen.getByText('O plano não inclui Marketing.')).toBeTruthy()
    expect(mainSwitch().disabled).toBe(true)
    view.unmount()
    mocks.data = { ...(mocks.data as object), ativo: true }
    render(<MarketingSettingsTab />)
    expect(mainSwitch().disabled).toBe(false)
  })

  it('salva o texto novo; quem só consulta não vê o botão', async () => {
    const view = render(<MarketingSettingsTab />)
    const [field] = screen.getAllByRole('textbox')
    fireEvent.change(field!, { target: { value: `${TEXT} Pode mudar depois.` } })
    const save = screen.getByRole('button', { name: 'Salvar' }) as HTMLButtonElement
    await waitFor(() => expect(save.disabled).toBe(false))
    fireEvent.click(save)
    await waitFor(() => expect(mocks.save).toHaveBeenCalledWith(expect.objectContaining({ versao: 3, finalidades: ['atribuicao'], textos: { atribuicao: `${TEXT} Pode mudar depois.` } })))
    view.unmount()
    mocks.can = false
    render(<MarketingSettingsTab />)
    expect(screen.queryByRole('button', { name: 'Salvar' })).toBeNull()
  })
})
