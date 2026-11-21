/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { AxiosError, AxiosHeaders } from 'axios'

const mocks = vi.hoisted(() => ({ failWith: null as unknown, post: vi.fn(), refresh: vi.fn(), signOut: vi.fn(), navigate: vi.fn(), toast: { success: vi.fn(), error: vi.fn() } }))

vi.mock('framer-motion', async () => (await import('../../helpers/framer-motion')).framerMotionMock())
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: mocks.refresh, push: vi.fn() }) }))
vi.mock('sonner', () => ({ toast: mocks.toast }))
vi.mock('@/features/auth/session-client', () => ({ signOut: mocks.signOut }))
vi.mock('@/features/auth/navigate', () => ({ navigateTo: mocks.navigate }))
vi.mock('@/features/auth/components/AuthLayout', () => ({ AuthLayout: ({ children }: { children: React.ReactNode }) => <main>{children}</main> }))
vi.mock('@/features/companies/hooks/useCompleteCompanySetup', () => ({ useCompleteCompanySetup: () => ({ mutateAsync: async (input: unknown) => { if (mocks.failWith) throw mocks.failWith; return mocks.post(input) }, isPending: false }) }))

import { CompanySetupScreen } from '@/features/companies/components/onboarding/CompanySetupScreen'

const field = (id: string) => document.getElementById(id) as HTMLInputElement
const renderScreen = () => render(<CompanySetupScreen />)
const conflict = (code: string, error: string) =>
  new AxiosError('409', 'ERR_BAD_REQUEST', undefined, undefined, { status: 409, statusText: 'Conflict', headers: {}, config: { headers: new AxiosHeaders() }, data: { success: false, error, code } })

beforeEach(() => {
  mocks.failWith = null
  mocks.post.mockResolvedValue({ companyId: 'c1', slug: 'acme' })
})
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('"Crie sua empresa" (ZC-11)', () => {
  it('nome e identificador (sugerido pelo nome); cria e entra no CRM criado', async () => {
    renderScreen()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Crie sua empresa')
    expect(screen.queryByText('Empresa ativa')).toBeNull()
    fireEvent.change(field('company-setup-nome'), { target: { value: 'Padaria São João' } })
    expect(field('company-setup-slug').value).toBe('padaria-sao-joao')
    fireEvent.click(screen.getByRole('button', { name: 'Criar empresa' }))
    await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith('/inicio'))
    expect(mocks.post).toHaveBeenCalledWith({ nome: 'Padaria São João', slug: 'padaria-sao-joao' })
    expect(mocks.toast.success).toHaveBeenCalledWith('Empresa criada')
  })

  it('slug já usado: erro no campo do identificador, sem sair da tela', async () => {
    mocks.failWith = conflict('SLUG_TAKEN', 'Este identificador já está em uso por outra empresa')
    renderScreen()
    fireEvent.change(field('company-setup-nome'), { target: { value: 'Acme' } })
    fireEvent.click(screen.getByRole('button', { name: 'Criar empresa' }))
    expect(await screen.findByText('Este identificador já está em uso por outra empresa')).toBeTruthy()
    expect(field('company-setup-slug').getAttribute('aria-invalid')).toBe('true')
    expect(mocks.navigate).not.toHaveBeenCalled()
  })

  it('outra aba já criou a empresa: relê a página', async () => {
    mocks.failWith = conflict('COMPANY_SETUP_DONE', 'Sua conta já tem uma empresa. Recarregue a página.')
    renderScreen()
    fireEvent.change(field('company-setup-nome'), { target: { value: 'Acme' } })
    fireEvent.click(screen.getByRole('button', { name: 'Criar empresa' }))
    await waitFor(() => expect(mocks.refresh).toHaveBeenCalled())
  })

  it('sem preencher, nada é enviado; "Sair" encerra a sessão', async () => {
    renderScreen()
    fireEvent.click(screen.getByRole('button', { name: 'Criar empresa' }))
    expect(await screen.findByText('Informe ao menos 2 caracteres')).toBeTruthy()
    expect(mocks.post).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Sair' }))
    expect(mocks.signOut).toHaveBeenCalled()
  })
})
