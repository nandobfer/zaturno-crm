/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

// O canvas tem teste próprio (`landing-particles.test.tsx`); aqui só a página.
vi.mock('@/features/landing/components/particles/LandingParticles', () => ({ LandingParticles: ({ variant }: { variant: string }) => <div data-testid={`particles-${variant}`} /> }))

import { LandingPage } from '@/features/landing/components/LandingPage'
import { stubMatchMedia } from '../../helpers/hero-particles'
import { LANDING_FEATURES } from '@/features/landing/content'
import { PAGE_GUTTER_X } from '@/components/crm/page-gutter'

const plans = [
  { id: 'a', nome: 'Essencial', publico: 'Para começar', preco: 149, periodo: 'mensal' as const, beneficios: ['Atendimento pelo WhatsApp', 'Funil'], destaque: false },
  { id: 'b', nome: 'Rede', publico: '', preco: 8990, periodo: 'anual' as const, beneficios: ['Filiais ilimitadas'], destaque: true },
]

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const ctaLinks = () => screen.getAllByRole('link').filter((link) => /Testar agora|Entrar|Acessar meus CRMs/.test(link.textContent ?? '')).map((link) => `${link.textContent?.trim()} → ${link.getAttribute('href')}`)

describe('página de apresentação (ZC-9)', () => {
  it('sem sessão: "Testar agora" (cadastro) e "Entrar" no topo, no início e no convite final; nada de "Acessar meus CRMs"', () => {
    render(<LandingPage signedIn={false} signupOpen plans={plans} />)
    const links = ctaLinks()
    expect(links.filter((link) => link === 'Testar agora → /sign-up').length).toBeGreaterThanOrEqual(3)
    expect(links).toContain('Entrar → /sign-in')
    expect(links.some((link) => link.startsWith('Acessar meus CRMs'))).toBe(false)
    expect(within(screen.getByTestId('landing-footer')).getByRole('link', { name: 'Entrar' }).getAttribute('href')).toBe('/sign-in')
  })

  it('com sessão: só "Acessar meus CRMs", levando ao início do app', () => {
    render(<LandingPage signedIn signupOpen plans={plans} />)
    const links = ctaLinks()
    expect(links.length).toBeGreaterThanOrEqual(3)
    expect(links.every((link) => link === 'Acessar meus CRMs → /inicio')).toBe(true)
  })

  it('topo, início, recursos, como funciona, planos, convite final e rodapé com os links legais', () => {
    render(<LandingPage signedIn={false} signupOpen plans={plans} />)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('Transforme conversas em vendas')
    for (const title of ['Tudo o que sua equipe precisa para vender mais', 'Comece a vender melhor em três passos', 'Escolha o plano ideal para a sua empresa', 'Pronto para vender mais?']) {
      expect(screen.getByRole('heading', { level: 2, name: title })).toBeTruthy()
    }
    expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(expect.arrayContaining(LANDING_FEATURES.items.map((item) => item.title)))
    const footer = within(screen.getByTestId('landing-footer'))
    expect(footer.getByRole('link', { name: 'Termos de uso' }).getAttribute('href')).toBe('/termos')
    expect(footer.getByRole('link', { name: 'Política de privacidade' }).getAttribute('href')).toBe('/privacidade')
    expect(footer.getByText(`Zaturno · ${new Date().getFullYear()}`)).toBeTruthy()
    expect(screen.getByTestId('particles-constellation')).toBeTruthy()
    expect(screen.getByTestId('particles-dust')).toBeTruthy()
    expect(screen.getByTestId('particles-network')).toBeTruthy()
  })

  it('planos: preço com o período, benefícios e o selo; no lugar do botão, "Em desenvolvimento" sem controle', () => {
    render(<LandingPage signedIn={false} signupOpen plans={plans} />)
    const cards = screen.getAllByTestId('landing-plan')
    expect(cards).toHaveLength(2)
    const rede = within(cards[1]!)
    expect(rede.getByText('R$ 8.990,00')).toBeTruthy()
    expect(rede.getByText('/ano')).toBeTruthy()
    expect(rede.getByText('Mais escolhido')).toBeTruthy()
    expect(rede.getByText('Em desenvolvimento')).toBeTruthy()
    expect(rede.queryByRole('button')).toBeNull()
    expect(rede.queryByRole('link')).toBeNull()
    expect(within(cards[0]!).getByText('Atendimento pelo WhatsApp')).toBeTruthy()
  })

  it('sem plano ativo: a seção Planos e a âncora do topo somem', () => {
    render(<LandingPage signedIn={false} signupOpen plans={[]} />)
    expect(screen.queryByRole('heading', { name: 'Escolha o plano ideal para a sua empresa' })).toBeNull()
    expect(screen.queryByRole('link', { name: 'Planos' })).toBeNull()
    expect(screen.queryByTestId('particles-dust')).toBeNull()
  })

  it('celular: o menu abre e fecha ao escolher uma seção', async () => {
    render(<LandingPage signedIn={false} signupOpen plans={plans} />)
    fireEvent.click(screen.getByRole('button', { name: 'Abrir menu' }))
    const menu = document.getElementById('landing-mobile-menu')!
    expect(menu).toBeTruthy()
    fireEvent.click(within(menu).getByRole('link', { name: 'Recursos' }))
    await waitFor(() => expect(document.getElementById('landing-mobile-menu')).toBeNull())
    expect(screen.getByRole('button', { name: 'Abrir menu' }).getAttribute('aria-expanded')).toBe('false')
  })

  it('arte do início (globo, painel e cartões animados) só monta a partir de lg; no celular nem entra na árvore', () => {
    stubMatchMedia(false)
    render(<LandingPage signedIn={false} signupOpen plans={plans} />)
    expect(screen.queryByTestId('landing-hero-art')).toBeNull()
    cleanup()
    stubMatchMedia(true)
    render(<LandingPage signedIn={false} signupOpen plans={plans} />)
    expect(screen.getByTestId('landing-hero-art')).toBeTruthy()
  })

  it('respiro lateral padrão do sistema (16, 24 e 32px), sem largura máxima centralizada', () => {
    const { container } = render(<LandingPage signedIn={false} signupOpen plans={plans} />)
    const gutters = [...container.querySelectorAll('[class]')].filter((el) => PAGE_GUTTER_X.split(' ').every((cls) => el.classList.contains(cls)))
    // topo, início, recursos, como funciona, planos, convite final e rodapé
    expect(gutters.length).toBeGreaterThanOrEqual(7)
    const classes = [...container.querySelectorAll('[class]')].map((el) => el.getAttribute('class') ?? '').join(' ')
    expect(classes).not.toMatch(/max-w-6xl|sm:px-600/)
  })

  it('o logo do topo e o do rodapé levam à página de apresentação', () => {
    render(<LandingPage signedIn signupOpen plans={plans} />)
    const logos = screen.getAllByRole('link', { name: 'Zaturno CRM: página inicial' })
    expect(logos).toHaveLength(2)
    expect(within(screen.getByTestId('landing-header')).getByRole('link', { name: 'Zaturno CRM: página inicial' }).getAttribute('href')).toBe('/')
    expect(within(screen.getByTestId('landing-footer')).getByRole('link', { name: 'Zaturno CRM: página inicial' }).getAttribute('href')).toBe('/')
  })

  it('página da plataforma no tema escuro (nunca a marca de uma empresa)', () => {
    render(<LandingPage signedIn={false} signupOpen plans={plans} />)
    const root = screen.getByTestId('landing-page')
    expect(root.getAttribute('data-theme')).toBe('dark')
    expect(root.getAttribute('data-brand')).toBe('zaturno')
  })
})
