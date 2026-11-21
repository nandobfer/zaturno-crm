/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

const mocks = vi.hoisted(() => ({ signIn: vi.fn(), navigate: vi.fn() }))

vi.mock('framer-motion', async () => (await import('../../helpers/framer-motion')).framerMotionMock())
vi.mock('next-auth/react', () => ({ signIn: mocks.signIn }))
vi.mock('@/features/auth/navigate', () => ({ navigateTo: mocks.navigate }))

import { SignInForm } from '@/features/auth/components/SignInForm'

const props = { googleEnabled: false, signupEnabled: false, callbackUrl: '/acme/funil', initialError: null }

const credentialsCalls = () => mocks.signIn.mock.calls.filter(([provider]) => provider === 'credentials')

beforeEach(() => {
  mocks.signIn.mockResolvedValue({ ok: true, status: 200, url: 'http://crm.test/acme/funil' })
})
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

const fill = (email: string, senha: string) => {
  fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: email } })
  fireEvent.change(screen.getByLabelText('Senha'), { target: { value: senha } })
}

describe('tela de entrada', () => {
  it('sem Google e sem cadastro aberto: só E-mail, Senha e Entrar (nenhum caminho de cadastro)', () => {
    const { container } = render(<SignInForm {...props} />)
    expect(screen.getByRole('button', { name: 'Entrar' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Google/ })).toBeNull()
    expect(container.querySelector('a[href^="/sign-up"]')).toBeNull()
    expect(screen.queryByRole('heading')).toBeNull()
  })

  it('com a integração e o perfil padrão: "Entrar com Google" e "Criar conta"', () => {
    render(<SignInForm {...props} googleEnabled signupEnabled />)
    expect(screen.getByRole('button', { name: /Entrar com Google/ })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Criar conta' }).getAttribute('href')).toBe('/sign-up')
  })

  it('campos vazios: "Informe o e-mail e a senha." sem chamar o servidor', async () => {
    render(<SignInForm {...props} />)
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }))
    expect(await screen.findByText('Informe o e-mail e a senha.')).toBeTruthy()
    expect(mocks.signIn).not.toHaveBeenCalled()
  })

  it('certo: entra e navega para o destino', async () => {
    render(<SignInForm {...props} />)
    fill('ana@x.com', 'S3nhaForte!')
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }))
    await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith('/acme/funil'))
    expect(credentialsCalls()).toEqual([['credentials', { email: 'ana@x.com', senha: 'S3nhaForte!', redirect: false, redirectTo: '/acme/funil' }]])
  })

  it('errado: mostra "E-mail ou senha inválidos." e mantém os campos', async () => {
    mocks.signIn.mockResolvedValue({ ok: false, status: 401, error: 'CredentialsSignin', code: 'credentials', url: null })
    render(<SignInForm {...props} />)
    fill('ana@x.com', 'errada')
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }))
    expect(await screen.findByText('E-mail ou senha inválidos.')).toBeTruthy()
    expect((screen.getByLabelText('E-mail') as HTMLInputElement).value).toBe('ana@x.com')
    expect((screen.getByLabelText('Senha') as HTMLInputElement).value).toBe('errada')
    expect(mocks.navigate).not.toHaveBeenCalled()
  })

  it('desativado: "Usuário sem acesso. Fale com o administrador."; destino externo vira /', async () => {
    mocks.signIn.mockResolvedValue({ ok: false, status: 401, error: 'CredentialsSignin', code: 'inactive', url: null })
    render(<SignInForm {...props} callbackUrl="https://malicioso.com" />)
    fill('ana@x.com', 'S3nhaForte!')
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }))
    expect(await screen.findByText('Usuário sem acesso. Fale com o administrador.')).toBeTruthy()
    expect(credentialsCalls()[0]![1]).toMatchObject({ redirectTo: '/' })
  })

  it('erro vindo da URL (ex.: Google recusado) aparece ao abrir; Google navega para a autorização', async () => {
    render(<SignInForm {...props} googleEnabled initialError="Usuário sem acesso. Fale com o administrador." />)
    expect(screen.getByRole('alert').textContent).toContain('Usuário sem acesso. Fale com o administrador.')
    fireEvent.click(screen.getByRole('button', { name: /Entrar com Google/ }))
    await waitFor(() => expect(mocks.signIn).toHaveBeenCalledWith('google', { redirectTo: '/acme/funil' }))
  })
})
