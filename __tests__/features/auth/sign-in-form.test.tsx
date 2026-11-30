/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

const mocks = vi.hoisted(() => ({ signIn: vi.fn(), navigate: vi.fn() }))

vi.mock('framer-motion', async () => (await import('../../helpers/framer-motion')).framerMotionMock())
vi.mock('next-auth/react', () => ({ signIn: mocks.signIn }))
vi.mock('@/features/auth/navigate', () => ({ navigateTo: mocks.navigate }))

import { SignInForm } from '@/features/auth/components/SignInForm'
import { REMEMBERED_EMAIL_KEY } from '@/features/auth/hooks/useRememberedEmail'

const props = { googleEnabled: false, signupEnabled: false, callbackUrl: '/acme/funil', initialError: null }

const credentialsCalls = () => mocks.signIn.mock.calls.filter(([provider]) => provider === 'credentials')

beforeEach(() => {
  mocks.signIn.mockResolvedValue({ ok: true, status: 200, url: 'http://crm.test/acme/funil' })
})
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  window.localStorage.clear()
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
    // Sem Google e sem cadastro, nem o divisor "ou" aparece.
    expect(screen.queryByTestId('auth-divider')).toBeNull()
    expect(screen.queryByText('ou')).toBeNull()
  })

  it('layout da referência: "Acesse seu CRM" (CRM no neon), subtítulo, campos com ícone, lembrar e esqueci', () => {
    render(<SignInForm {...props} />)
    const heading = screen.getByRole('heading', { level: 1 })
    expect(heading.textContent).toBe('Acesse seu CRM')
    expect(heading.querySelector('span')?.textContent).toBe('CRM')
    expect(heading.querySelector('span')?.classList.contains('text-brand')).toBe(true)
    expect(screen.getByText('Gerencie seus leads, vendas e oportunidades em um só lugar.')).toBeTruthy()
    expect(screen.getByLabelText('E-mail').getAttribute('type')).toBe('email')
    expect(screen.getByRole('checkbox', { name: 'Lembrar meu acesso' }).getAttribute('aria-checked')).toBe('false')
    expect(screen.getByRole('link', { name: 'Esqueci minha senha' }).getAttribute('href')).toBe('/forgot-password')
  })

  it('ZC-78: recuperação indisponível na integração Autenticação esconde o "Esqueci minha senha"', () => {
    render(<SignInForm {...props} passwordResetEnabled={false} />)
    expect(screen.queryByRole('link', { name: 'Esqueci minha senha' })).toBeNull()
    expect(screen.getByRole('checkbox', { name: 'Lembrar meu acesso' })).toBeTruthy()
  })

  it('olho da senha: "Mostrar senha" mostra o texto e vira "Ocultar senha"', () => {
    render(<SignInForm {...props} />)
    const senha = screen.getByLabelText('Senha')
    expect(senha.getAttribute('type')).toBe('password')
    fireEvent.click(screen.getByRole('button', { name: 'Mostrar senha' }))
    expect(senha.getAttribute('type')).toBe('text')
    fireEvent.click(screen.getByRole('button', { name: 'Ocultar senha' }))
    expect(senha.getAttribute('type')).toBe('password')
  })

  it('a ordem de foco é a natural: e-mail, senha, olho, lembrar, esqueci, entrar', () => {
    const { container } = render(<SignInForm {...props} />)
    const focusables = [...container.querySelectorAll('input:not([type=hidden]), button, a[href]')].filter((el) => el.getAttribute('tabindex') !== '-1' && !(el as HTMLInputElement).hidden && el.getAttribute('aria-hidden') !== 'true')
    const names = focusables.map((el) => el.getAttribute('aria-label') ?? el.getAttribute('id') ?? el.textContent?.trim())
    expect(names.slice(0, 6)).toEqual(['sign-in-email', 'sign-in-senha', 'Mostrar senha', 'sign-in-lembrar', 'Esqueci minha senha', 'Entrar'])
  })

  it('com a integração e o perfil padrão: "Entrar com Google" e "Criar conta"', () => {
    render(<SignInForm {...props} googleEnabled signupEnabled />)
    expect(screen.getByRole('button', { name: /Entrar com Google/ })).toBeTruthy()
    expect(screen.getByTestId('auth-divider').textContent).toContain('ou')
    // ZC-23: o cadastro leva o mesmo destino (ex.: `/assinar`), para voltar a ele depois de criar a conta.
    expect(screen.getByRole('link', { name: 'Criar conta' }).getAttribute('href')).toBe(`/sign-up?callbackUrl=${encodeURIComponent(props.callbackUrl!)}`)
  })

  it('ZC-71: com "E-mail e senha" desligado, "Criar conta" (cadastro por senha) não aparece', () => {
    render(<SignInForm {...props} googleEnabled signupEnabled passwordEnabled={false} />)
    expect(screen.queryByRole('link', { name: 'Criar conta' })).toBeNull()
  })

  it('sem destino (ou destino = início do app): "Criar conta" vai ao cadastro sem parâmetro', () => {
    render(<SignInForm {...props} callbackUrl={null} googleEnabled signupEnabled />)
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

  it('lembrar marcado: guarda só o e-mail e, na próxima visita, preenche o campo e marca a opção', async () => {
    render(<SignInForm {...props} />)
    fill('ana@x.com', 'S3nhaForte!')
    fireEvent.click(screen.getByRole('checkbox', { name: 'Lembrar meu acesso' }))
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }))
    await waitFor(() => expect(mocks.navigate).toHaveBeenCalled())
    expect(window.localStorage.getItem(REMEMBERED_EMAIL_KEY)).toBe('ana@x.com')
    expect(JSON.stringify({ ...window.localStorage })).not.toContain('S3nhaForte!')

    cleanup()
    render(<SignInForm {...props} />)
    await waitFor(() => expect((screen.getByLabelText('E-mail') as HTMLInputElement).value).toBe('ana@x.com'))
    expect(screen.getByRole('checkbox', { name: 'Lembrar meu acesso' }).getAttribute('aria-checked')).toBe('true')
    expect((screen.getByLabelText('Senha') as HTMLInputElement).value).toBe('')
  })

  it('lembrar desmarcado com e-mail guardado: a entrada certa apaga o guardado', async () => {
    window.localStorage.setItem(REMEMBERED_EMAIL_KEY, 'ana@x.com')
    render(<SignInForm {...props} />)
    await waitFor(() => expect((screen.getByLabelText('E-mail') as HTMLInputElement).value).toBe('ana@x.com'))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Lembrar meu acesso' }))
    fireEvent.change(screen.getByLabelText('Senha'), { target: { value: 'S3nhaForte!' } })
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }))
    await waitFor(() => expect(mocks.navigate).toHaveBeenCalled())
    expect(window.localStorage.getItem(REMEMBERED_EMAIL_KEY)).toBeNull()
  })

  it('lembrar marcado, mas a entrada falha (e-mail guardado que não existe mais): erro genérico e nada muda', async () => {
    window.localStorage.setItem(REMEMBERED_EMAIL_KEY, 'antigo@x.com')
    mocks.signIn.mockResolvedValue({ ok: false, status: 401, error: 'CredentialsSignin', code: 'credentials', url: null })
    render(<SignInForm {...props} />)
    await waitFor(() => expect((screen.getByLabelText('E-mail') as HTMLInputElement).value).toBe('antigo@x.com'))
    fireEvent.change(screen.getByLabelText('Senha'), { target: { value: 'qualquer' } })
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }))
    expect(await screen.findByText('E-mail ou senha inválidos.')).toBeTruthy()
    expect(window.localStorage.getItem(REMEMBERED_EMAIL_KEY)).toBe('antigo@x.com')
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
    expect(credentialsCalls()[0]![1]).toMatchObject({ redirectTo: '/inicio' })
  })

  it('erro vindo da URL (ex.: Google recusado) aparece ao abrir; Google navega para a autorização', async () => {
    render(<SignInForm {...props} googleEnabled initialError="Usuário sem acesso. Fale com o administrador." />)
    expect(screen.getByRole('alert').textContent).toContain('Usuário sem acesso. Fale com o administrador.')
    fireEvent.click(screen.getByRole('button', { name: /Entrar com Google/ }))
    await waitFor(() => expect(mocks.signIn).toHaveBeenCalledWith('google', { redirectTo: '/acme/funil' }))
  })
})
