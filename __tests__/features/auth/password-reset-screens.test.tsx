/** @vitest-environment happy-dom */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { inviteTexts, passwordResetTexts, type PasswordResetPublicSettings } from '@nandobfer/integracoes/auth'

const mocks = vi.hoisted(() => ({ post: vi.fn() }))

vi.mock('framer-motion', async () => (await import('../../helpers/framer-motion')).framerMotionMock())
vi.mock('@/lib/api', () => ({ api: { post: mocks.post } }))

import { AcceptInviteScreen, ForgotPasswordScreen, INVITE_UNAVAILABLE_TEXT, PASSWORD_RESET_UNAVAILABLE_TEXT, ResetPasswordScreen } from '@/features/auth/components/PasswordResetScreens'

/** Telas do "Esqueci minha senha" (ZC-78): o fluxo do módulo Autenticação com as peças do DS Zaturno e o axios do CRM. */

const settings = (available = true): PasswordResetPublicSettings => ({ available, reason: available ? null : 'smtp-missing', passwordMinLength: 8, texts: passwordResetTexts({ passwordResetRequestTitle: 'Recuperar acesso' }) })
const TOKEN = 't'.repeat(43)

beforeEach(() => mocks.post.mockReset())
afterEach(cleanup)

describe('/forgot-password', () => {
  it('disponível: título da integração na moldura de entrada, campo do DS e pedido pelo axios do CRM', async () => {
    mocks.post.mockResolvedValue({ data: { success: true, data: { requested: true } } })
    render(<ForgotPasswordScreen settings={settings()} />)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Recuperar acesso')
    expect(screen.getByTestId('auth-heading-bar')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'ana@x.com' } })
    fireEvent.click(screen.getByRole('button', { name: /Enviar link/ }))
    await waitFor(() => expect(screen.getByTestId('forgot-password-sent')).toBeTruthy())
    expect(mocks.post).toHaveBeenCalledWith('/integrations/auth/password-reset/request', { email: 'ana@x.com' })
    expect(screen.getByRole('link', { name: 'Voltar para a entrada' }).getAttribute('href')).toBe('/sign-in')
  })

  it('indisponível: só o aviso e a volta, sem formulário nem "Em desenvolvimento"', () => {
    render(<ForgotPasswordScreen settings={settings(false)} />)
    expect(screen.getByTestId('password-reset-unavailable').textContent).toContain(PASSWORD_RESET_UNAVAILABLE_TEXT)
    expect(screen.queryByLabelText('E-mail')).toBeNull()
    expect(screen.queryByText('Em desenvolvimento')).toBeNull()
    expect(screen.getByRole('link', { name: 'Voltar para a entrada' }).getAttribute('href')).toBe('/sign-in')
  })
})

describe('/reset-password', () => {
  it('link válido: campos de senha do DS com o olho; redefine e leva à entrada', async () => {
    mocks.post.mockResolvedValueOnce({ data: { success: true, data: { valid: true } } }).mockResolvedValueOnce({ data: { success: true, data: { reset: true } } })
    render(<ResetPasswordScreen settings={settings()} token={TOKEN} />)
    await waitFor(() => expect(screen.getByLabelText('Nova senha')).toBeTruthy())
    expect(screen.getAllByRole('button', { name: 'Mostrar senha' })).toHaveLength(2)
    fireEvent.change(screen.getByLabelText('Nova senha'), { target: { value: 'nova-senha-1' } })
    fireEvent.change(screen.getByLabelText('Confirme a nova senha'), { target: { value: 'nova-senha-1' } })
    fireEvent.click(screen.getByRole('button', { name: /Redefinir senha/ }))
    await waitFor(() => expect(screen.getByTestId('reset-password-done')).toBeTruthy())
    expect(mocks.post).toHaveBeenLastCalledWith('/integrations/auth/password-reset/confirm', { token: TOKEN, senha: 'nova-senha-1', confirmarSenha: 'nova-senha-1' })
    expect(screen.getByRole('link', { name: 'Ir para a entrada' }).getAttribute('href')).toBe('/sign-in')
  })

  it('sem token: link inválido com "Pedir um novo link" para /forgot-password', () => {
    render(<ResetPasswordScreen settings={settings()} token={null} />)
    expect(screen.getByRole('link', { name: 'Pedir um novo link' }).getAttribute('href')).toBe('/forgot-password')
    expect(mocks.post).not.toHaveBeenCalled()
  })

  it('indisponível: só o aviso', () => {
    render(<ResetPasswordScreen settings={settings(false)} token={TOKEN} />)
    expect(screen.getByTestId('password-reset-unavailable')).toBeTruthy()
    expect(mocks.post).not.toHaveBeenCalled()
  })
})

describe('/accept-invite (ZC-82)', () => {
  const invite = (acceptable = true) => ({ acceptable, passwordMinLength: 8, texts: inviteTexts({}) })

  it('link válido: confere o link, define a senha pelo axios do CRM e leva à entrada', async () => {
    mocks.post.mockResolvedValueOnce({ data: { success: true, data: { valid: true } } }).mockResolvedValueOnce({ data: { success: true, data: { accepted: true } } })
    render(<AcceptInviteScreen settings={invite()} token={TOKEN} />)
    await waitFor(() => expect(screen.getByLabelText('Senha')).toBeTruthy())
    expect(mocks.post).toHaveBeenCalledWith('/integrations/auth/invite/verify', { token: TOKEN })
    fireEvent.change(screen.getByLabelText('Senha'), { target: { value: 'nova-senha-1' } })
    fireEvent.change(screen.getByLabelText('Confirme a senha'), { target: { value: 'nova-senha-1' } })
    fireEvent.click(screen.getByRole('button', { name: /Definir senha/ }))
    await waitFor(() => expect(screen.getByTestId('accept-invite-done')).toBeTruthy())
    expect(mocks.post).toHaveBeenLastCalledWith('/integrations/auth/invite/accept', { token: TOKEN, senha: 'nova-senha-1', confirmarSenha: 'nova-senha-1' })
  })

  it('link vencido ou usado: a mensagem de convite inválido', async () => {
    mocks.post.mockResolvedValueOnce({ data: { success: true, data: { valid: false } } })
    render(<AcceptInviteScreen settings={invite()} token={TOKEN} />)
    await waitFor(() => expect(screen.getByTestId('accept-invite-invalid')).toBeTruthy())
  })

  it('convite indisponível (app sem o convite, desligado ou e-mail e senha desligado): só o aviso e a volta', () => {
    render(<AcceptInviteScreen settings={invite(false)} token={TOKEN} />)
    expect(screen.getByTestId('password-reset-unavailable').textContent).toContain(INVITE_UNAVAILABLE_TEXT)
    expect(screen.queryByLabelText('Senha')).toBeNull()
    expect(mocks.post).not.toHaveBeenCalled()
  })
})
