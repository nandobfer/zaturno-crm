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

const renderForm = (callbackUrl: string | null = null) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { mutations: { retry: false } } })}>
      <SignUpForm versaoTermos={2} callbackUrl={callbackUrl} />
    </QueryClientProvider>,
  )

const field = (id: string) => document.getElementById(id) as HTMLInputElement
const tab = (name: string) => screen.getByRole('tab', { name: new RegExp(name) })
const selected = (name: string) => tab(name).getAttribute('aria-selected') === 'true'

const fillCompany = (nome = 'Padaria São João') => fireEvent.change(field('sign-up-empresa-nome'), { target: { value: nome } })
const fillUser = (senha = 'S3nhaForte!', confirmar = senha, aceitar = true) => {
  fireEvent.change(field('sign-up-nome'), { target: { value: 'Ana Souza' } })
  fireEvent.change(field('sign-up-email'), { target: { value: 'ana@x.com' } })
  fireEvent.change(field('sign-up-senha'), { target: { value: senha } })
  fireEvent.change(field('sign-up-confirmar-senha'), { target: { value: confirmar } })
  if (aceitar) fireEvent.click(screen.getByRole('checkbox', { name: /Li e aceito/ }))
}
const fill = (senha = 'S3nhaForte!', confirmar = senha, aceitar = true) => {
  fillCompany()
  fireEvent.mouseDown(tab('Usuário'), { button: 0 })
  fillUser(senha, confirmar, aceitar)
}
const conflict = (code: string, error: string) =>
  new AxiosError('409', 'ERR_BAD_REQUEST', undefined, undefined, { status: 409, statusText: 'Conflict', headers: {}, config: { headers: new AxiosHeaders() }, data: { success: false, error, code } })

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

  it('ZC-11: cria a empresa (slug sugerido pelo nome) e a conta juntas e já entra', async () => {
    renderForm()
    fill()
    fireEvent.click(screen.getByRole('button', { name: 'Criar conta' }))
    await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith('/inicio'))
    expect(mocks.post).toHaveBeenCalledWith('/auth/register', { empresa: { nome: 'Padaria São João', slug: 'padaria-sao-joao' }, nome: 'Ana Souza', email: 'ana@x.com', senha: 'S3nhaForte!', confirmarSenha: 'S3nhaForte!', aceiteTermos: true, versaoTermos: 2 })
    expect(mocks.signIn).toHaveBeenCalledWith('credentials', { email: 'ana@x.com', senha: 'S3nhaForte!', redirect: false, redirectTo: '/inicio' })
  })

  it('ZC-23: com destino (ex.: /assinar), entra e segue para ele; o link "Entrar" preserva o destino', async () => {
    const assinar = '/assinar?plano=terra&ciclo=anual'
    renderForm(assinar)
    expect(screen.getByRole('link', { name: 'Entrar' }).getAttribute('href')).toBe(`/sign-in?callbackUrl=${encodeURIComponent(assinar)}`)
    fill()
    fireEvent.click(screen.getByRole('button', { name: 'Criar conta' }))
    await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith(assinar))
    expect(mocks.signIn).toHaveBeenCalledWith('credentials', expect.objectContaining({ redirectTo: assinar }))
  })

  it('ZC-23: destino inseguro (outro site) é ignorado: vai para /inicio', async () => {
    renderForm('https://evil.test/x')
    fill()
    fireEvent.click(screen.getByRole('button', { name: 'Criar conta' }))
    await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith('/inicio'))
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

  it('ZC-11: abas Empresa e Usuário; trocar de aba não perde o que foi digitado', () => {
    renderForm()
    expect(selected('Empresa')).toBe(true)
    fillCompany('Acme')
    fireEvent.mouseDown(tab('Usuário'), { button: 0 })
    expect(selected('Usuário')).toBe(true)
    fireEvent.change(field('sign-up-email'), { target: { value: 'ana@x.com' } })
    fireEvent.mouseDown(tab('Empresa'), { button: 0 })
    expect(field('sign-up-empresa-nome').value).toBe('Acme')
    expect(field('sign-up-empresa-slug').value).toBe('acme')
    expect(field('sign-up-email').value).toBe('ana@x.com')
  })

  it('ZC-11: slug editado à mão deixa de acompanhar o nome', () => {
    renderForm()
    fillCompany('Acme')
    fireEvent.change(field('sign-up-empresa-slug'), { target: { value: 'meu-crm' } })
    fillCompany('Acme Ltda')
    expect(field('sign-up-empresa-slug').value).toBe('meu-crm')
  })

  it('ZC-11: empresa sem preencher leva à aba Empresa com o erro; nada é enviado', async () => {
    renderForm()
    fireEvent.mouseDown(tab('Usuário'), { button: 0 })
    fillUser()
    fireEvent.click(screen.getByRole('button', { name: 'Criar conta' }))
    await waitFor(() => expect(selected('Empresa')).toBe(true))
    expect(await screen.findByText('Informe ao menos 2 caracteres')).toBeTruthy()
    expect(mocks.post).not.toHaveBeenCalled()
  })

  it('e-mail já usado: o erro vai para o campo E-mail na aba Usuário e não entra', async () => {
    mocks.post.mockRejectedValue(conflict('EMAIL_TAKEN', 'Já existe uma conta com este e-mail.'))
    renderForm()
    fill()
    fireEvent.mouseDown(tab('Empresa'), { button: 0 })
    fireEvent.click(screen.getByRole('button', { name: 'Criar conta' }))
    expect(await screen.findByText('Já existe uma conta com este e-mail.')).toBeTruthy()
    expect(selected('Usuário')).toBe(true)
    expect(field('sign-up-email').getAttribute('aria-invalid')).toBe('true')
    expect(mocks.signIn).not.toHaveBeenCalled()
  })

  it('ZC-11: slug já usado: o erro vai para o identificador na aba Empresa', async () => {
    mocks.post.mockRejectedValue(conflict('SLUG_TAKEN', 'Este identificador já está em uso por outra empresa'))
    renderForm()
    fill()
    fireEvent.click(screen.getByRole('button', { name: 'Criar conta' }))
    expect(await screen.findByText('Este identificador já está em uso por outra empresa')).toBeTruthy()
    expect(selected('Empresa')).toBe(true)
    expect(field('sign-up-empresa-slug').getAttribute('aria-invalid')).toBe('true')
    expect(mocks.signIn).not.toHaveBeenCalled()
  })

  it('cadastro fechado: aviso com volta para a entrada, sem formulário', () => {
    const { container } = render(<SignUpUnavailable />)
    expect(screen.getByText('Cadastro indisponível')).toBeTruthy()
    expect(container.querySelector('form')).toBeNull()
    expect(screen.getByRole('link', { name: 'Voltar para a entrada' }).getAttribute('href')).toBe('/sign-in')
  })
})
