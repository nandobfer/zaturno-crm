import { describe, expect, it } from 'vitest'
import { credentialsErrorMessage, credentialsResultMessage, safeCallbackUrl, signInErrorMessage } from '@/features/auth/sign-in-errors'

describe('mensagens da tela de entrada', () => {
  it('senha errada ou e-mail desconhecido: a mesma mensagem genérica; usuário desativado: sem acesso', () => {
    expect(credentialsErrorMessage('credentials')).toBe('E-mail ou senha inválidos.')
    expect(credentialsErrorMessage(undefined)).toBe('E-mail ou senha inválidos.')
    expect(credentialsErrorMessage('inactive')).toBe('Usuário sem acesso. Fale com o administrador.')
  })

  it('resultado do signIn do cliente: entrou → null; recusado → mensagem pelo código', () => {
    expect(credentialsResultMessage({ ok: true })).toBeNull()
    expect(credentialsResultMessage({ ok: false, error: 'CredentialsSignin', code: 'credentials' })).toBe('E-mail ou senha inválidos.')
    expect(credentialsResultMessage({ ok: false, error: 'CredentialsSignin', code: 'inactive' })).toBe('Usuário sem acesso. Fale com o administrador.')
    expect(credentialsResultMessage({ ok: false, error: 'Configuration' })).toMatch(/Tente novamente/)
    expect(credentialsResultMessage(null)).toMatch(/Tente novamente/)
  })

  it('?error= do Google e do Auth.js', () => {
    expect(signInErrorMessage(null)).toBeNull()
    expect(signInErrorMessage('UserInactive')).toBe('Usuário sem acesso. Fale com o administrador.')
    expect(signInErrorMessage('SignupUnavailable')).toMatch(/Cadastro indisponível/)
    expect(signInErrorMessage('GoogleSignInFailed')).toMatch(/Google/)
    expect(signInErrorMessage('Configuration')).toBe('Não foi possível entrar agora. Tente novamente em instantes.')
  })
})

describe('destino depois de entrar (contra redirecionamento aberto)', () => {
  it('aceita caminhos relativos da aplicação, com query', () => {
    expect(safeCallbackUrl('/acme/funil?etapa=2')).toBe('/acme/funil?etapa=2')
  })

  it('externo, protocolo relativo, vazio, a raiz (página pública) ou a própria tela de entrada/cadastro → /inicio', () => {
    for (const raw of ['https://malicioso.com', '//malicioso.com', '/\\malicioso.com', '', null, undefined, '/sign-in', '/sign-up?x=1', 'acme', '/', '/?x=1']) {
      expect(safeCallbackUrl(raw)).toBe('/inicio')
    }
  })
})
