import { describe, expect, it } from 'vitest'
import { DEFAULT_LANDING_CONTENT } from '@/features/landing/content'
import { landingCtas } from '@/features/landing/utils/landing-cta'

const labels = DEFAULT_LANDING_CONTENT.botoes

describe('botões da página de apresentação (ZC-9)', () => {
  it('sem sessão e cadastro aberto: "Testar agora" leva ao cadastro e "Entrar" à entrada', () => {
    expect(landingCtas({ signedIn: false, signupOpen: true, labels })).toEqual({ primary: { label: 'Testar agora', href: '/sign-up' }, secondary: { label: 'Entrar', href: '/sign-in' } })
  })

  it('sem sessão e cadastro fechado: "Testar agora" leva à entrada', () => {
    expect(landingCtas({ signedIn: false, signupOpen: false, labels }).primary).toEqual({ label: 'Testar agora', href: '/sign-in' })
  })

  it('com sessão: só "Acessar meus CRMs", que leva ao início do app', () => {
    expect(landingCtas({ signedIn: true, signupOpen: true, labels })).toEqual({ primary: { label: 'Acessar meus CRMs', href: '/inicio' }, secondary: null })
  })

  it('ZC-14: os textos vêm da integração; os destinos não mudam', () => {
    const custom = { testarAgora: 'Começar', entrar: 'Login', acessarMeusCrms: 'Painel' }
    expect(landingCtas({ signedIn: false, signupOpen: false, labels: custom })).toEqual({ primary: { label: 'Começar', href: '/sign-in' }, secondary: { label: 'Login', href: '/sign-in' } })
    expect(landingCtas({ signedIn: true, signupOpen: true, labels: custom })).toEqual({ primary: { label: 'Painel', href: '/inicio' }, secondary: null })
  })
})
