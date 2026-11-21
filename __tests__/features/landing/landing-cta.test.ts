import { describe, expect, it } from 'vitest'
import { landingCtas } from '@/features/landing/utils/landing-cta'

describe('botões da página de apresentação (ZC-9)', () => {
  it('sem sessão e cadastro aberto: "Testar agora" leva ao cadastro e "Entrar" à entrada', () => {
    expect(landingCtas({ signedIn: false, signupOpen: true })).toEqual({ primary: { label: 'Testar agora', href: '/sign-up' }, secondary: { label: 'Entrar', href: '/sign-in' } })
  })

  it('sem sessão e cadastro fechado: "Testar agora" leva à entrada', () => {
    expect(landingCtas({ signedIn: false, signupOpen: false }).primary).toEqual({ label: 'Testar agora', href: '/sign-in' })
  })

  it('com sessão: só "Acessar meus CRMs", que leva ao início do app', () => {
    expect(landingCtas({ signedIn: true, signupOpen: true })).toEqual({ primary: { label: 'Acessar meus CRMs', href: '/inicio' }, secondary: null })
  })
})
