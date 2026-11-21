/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

const mocks = vi.hoisted(() => ({ post: vi.fn(), signIn: vi.fn(), navigate: vi.fn() }))

vi.mock('framer-motion', async () => (await import('../../helpers/framer-motion')).framerMotionMock())
vi.mock('@/lib/api', async () => {
  const actual = await vi.importActual<typeof import('@/lib/api')>('@/lib/api')
  return { ...actual, default: { post: mocks.post } }
})
vi.mock('next-auth/react', () => ({ signIn: mocks.signIn }))
vi.mock('@/features/auth/navigate', () => ({ navigateTo: mocks.navigate }))

import { AxiosError, AxiosHeaders } from 'axios'
import { SignUpForm } from '@/features/auth/components/SignUpForm'
import { SignUpUnavailable } from '@/features/auth/components/SignUpUnavailable'

const renderForm = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { mutations: { retry: false } } })}>
      <SignUpForm versaoTermos={2} />
    </QueryClientProvider>,
  )

const fill = (senha = 'S3nhaForte!', confirmar = senha, aceitar = true) => {
  fireEvent.change(screen.getByLabelText(/Nome/), { target: { value: 'Ana Souza' } })
  fireEvent.change(screen.getByLabelText(/E-mail/), { target: { value: 'ana@x.com' } })
  fireEvent.change(screen.getByLabelText(/^Senha/), { target: { value: senha } })
  fireEvent.change(screen.getByLabelText(/Confirmar senha/), { target: { value: confirmar } })
  if (aceitar) fireEvent.click(screen.getByRole('checkbox', { name: /Li e aceito/ }))
}

beforeEach(() => {
  mocks.post.mockResolvedValue({ data: { success: true, data: { id: 'p1', email: 'ana@x.com' } } })
  mocks.signIn.mockResolvedValue({ ok: true, status: 200, url: 'http://crm.test/' })
})
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('criar conta', () => {
  it('no layout da entrada: "Crie sua conta" e o mesmo subtítulo', () => {
    renderForm()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Crie sua conta')
    expect(screen.getByText('Gerencie seus leads, vendas e oportunidades em um só lugar.')).toBeTruthy()
  })

  it('cria a conta e já entra', async () => {
    renderForm()
    fill()
    fireEvent.click(screen.getByRole('button', { name: 'Criar conta' }))
    await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith('/inicio'))
    expect(mocks.post).toHaveBeenCalledWith('/auth/register', { nome: 'Ana Souza', email: 'ana@x.com', senha: 'S3nhaForte!', confirmarSenha: 'S3nhaForte!', aceiteTermos: true, versaoTermos: 2 })
    expect(mocks.signIn).toHaveBeenCalledWith('credentials', { email: 'ana@x.com', senha: 'S3nhaForte!', redirect: false, redirectTo: '/inicio' })
  })

  it('ZC-9: sem marcar o aceite dos termos, avisa e nada é enviado; os links abrem os termos e a privacidade', async () => {
    renderForm()
    fill('S3nhaForte!', 'S3nhaForte!', false)
    fireEvent.click(screen.getByRole('button', { name: 'Criar conta' }))
    expect(await screen.findByText('Aceite os termos de uso e a política de privacidade para criar a conta.')).toBeTruthy()
    expect(mocks.post).not.toHaveBeenCalled()
    expect(screen.getByRole('link', { name: 'termos de uso' }).getAttribute('href')).toBe('/termos')
    expect(screen.getByRole('link', { name: 'política de privacidade' }).getAttribute('href')).toBe('/privacidade')
  })

  it('senhas diferentes: "As senhas não conferem." e nada é enviado', async () => {
    renderForm()
    fill('S3nhaForte!', 'Outra123!')
    fireEvent.click(screen.getByRole('button', { name: 'Criar conta' }))
    expect(await screen.findByText('As senhas não conferem.')).toBeTruthy()
    expect(mocks.post).not.toHaveBeenCalled()
  })

  it('e-mail já usado: mostra o erro do servidor e não entra', async () => {
    const response = { status: 409, statusText: 'Conflict', headers: {}, config: { headers: new AxiosHeaders() }, data: { success: false, error: 'Já existe uma conta com este e-mail.' } }
    mocks.post.mockRejectedValue(new AxiosError('409', 'ERR_BAD_REQUEST', undefined, undefined, response))
    renderForm()
    fill()
    fireEvent.click(screen.getByRole('button', { name: 'Criar conta' }))
    expect(await screen.findByText('Já existe uma conta com este e-mail.')).toBeTruthy()
    expect(mocks.signIn).not.toHaveBeenCalled()
  })

  it('cadastro fechado: aviso com volta para a entrada, sem formulário', () => {
    const { container } = render(<SignUpUnavailable />)
    expect(screen.getByText('Cadastro indisponível')).toBeTruthy()
    expect(container.querySelector('form')).toBeNull()
    expect(screen.getByRole('link', { name: 'Voltar para a entrada' }).getAttribute('href')).toBe('/sign-in')
  })
})
