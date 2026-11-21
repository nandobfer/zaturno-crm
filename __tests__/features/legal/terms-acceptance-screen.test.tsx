/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { AxiosError, AxiosHeaders } from 'axios'

const mocks = vi.hoisted(() => ({ mine: vi.fn(), accept: vi.fn(), refresh: vi.fn(), signOut: vi.fn(), toast: { success: vi.fn(), error: vi.fn() } }))

vi.mock('framer-motion', async () => (await import('../../helpers/framer-motion')).framerMotionMock())
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: mocks.refresh, push: vi.fn() }) }))
vi.mock('sonner', () => ({ toast: mocks.toast }))
vi.mock('@/features/auth/session-client', () => ({ signOut: mocks.signOut }))
vi.mock('@/features/auth/components/AuthLayout', () => ({ AuthLayout: ({ children }: { children: React.ReactNode }) => <main>{children}</main> }))
vi.mock('@/features/legal/hooks/useLegal', () => ({
  useMyLegal: () => mocks.mine(),
  useAcceptLegal: () => ({ mutate: mocks.accept, isPending: false }),
}))

import { TermsAcceptanceScreen } from '@/features/legal/components/TermsAcceptanceScreen'

const vigente = { versao: 3, publicadoEm: '2026-11-21T12:00:00.000Z', publicadoPor: 'u', publicadoPorNome: null, notas: '', termosDeUso: '# Regras de uso', politicaPrivacidade: '# Seus dados' }
const mine = (over: Record<string, unknown> = {}) => ({ data: { vigente, versaoAceita: null, aceitoEm: null, aceiteNecessario: true, ...over }, isPending: false, isError: false, refetch: vi.fn() })

beforeEach(() => mocks.mine.mockReturnValue(mine()))
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

const acceptButton = () => screen.getByRole('button', { name: 'Aceitar e continuar' })

describe('tela de aceite dos termos (ZC-9)', () => {
  it('primeiro acesso: os dois textos, "Aceitar e continuar" só depois de marcar a caixa; aceita a versão vigente e relê a página', async () => {
    render(<TermsAcceptanceScreen />)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Termos de uso e privacidade')
    expect(screen.getByRole('tab', { name: 'Termos de uso' })).toBeTruthy()
    expect(screen.getByRole('tab', { name: 'Política de privacidade' })).toBeTruthy()
    expect(acceptButton().hasAttribute('disabled')).toBe(true)
    fireEvent.click(screen.getByRole('checkbox', { name: /Li e aceito .*\(versão 3\)/ }))
    fireEvent.click(acceptButton())
    expect(mocks.accept).toHaveBeenCalledWith(3, expect.any(Object))
    mocks.accept.mock.calls[0]![1].onSuccess()
    expect(mocks.refresh).toHaveBeenCalled()
    expect(mocks.toast.success).toHaveBeenCalledWith('Termos aceitos')
  })

  it('nova versão depois de um aceite: "Os termos foram atualizados"; versão desatualizada desmarca e recarrega', async () => {
    const state = mine({ versaoAceita: 2 })
    mocks.mine.mockReturnValue(state)
    render(<TermsAcceptanceScreen />)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Os termos foram atualizados')
    const checkbox = screen.getByRole('checkbox', { name: /Li e aceito/ })
    fireEvent.click(checkbox)
    fireEvent.click(acceptButton())
    const response = { status: 409, statusText: 'Conflict', headers: {}, config: { headers: new AxiosHeaders() }, data: { success: false, error: 'Há uma versão mais recente', code: 'LEGAL_VERSION_OUTDATED' } }
    mocks.accept.mock.calls[0]![1].onError(new AxiosError('409', 'ERR_BAD_REQUEST', undefined, undefined, response))
    await waitFor(() => expect(checkbox.getAttribute('aria-checked')).toBe('false'))
    expect(state.refetch).toHaveBeenCalled()
    expect(mocks.toast.error).toHaveBeenCalledWith('Há uma versão mais recente')
  })

  it('"Sair" encerra a sessão; nada a aceitar (outra aba aceitou) relê a página', () => {
    render(<TermsAcceptanceScreen />)
    fireEvent.click(screen.getByRole('button', { name: 'Sair' }))
    expect(mocks.signOut).toHaveBeenCalled()
    cleanup()
    mocks.mine.mockReturnValue(mine({ aceiteNecessario: false }))
    render(<TermsAcceptanceScreen />)
    expect(mocks.refresh).toHaveBeenCalled()
  })
})
