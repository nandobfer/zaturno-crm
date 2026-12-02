/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

// O canvas tem teste próprio (`landing-particles.test.tsx`); aqui só a página.
vi.mock('@/features/landing/components/particles/LandingParticles', () => ({
  LandingParticles: ({ id, variant, layer = 'block' }: { id: string; variant: string; layer?: string }) => <div data-testid={`particles-${variant}`} data-id={id} data-layer={layer} />,
}))

const router = vi.hoisted(() => ({ push: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => router }))

import { LandingPage } from '@/features/landing/components/LandingPage'
import { stubMatchMedia } from '../../helpers/hero-particles'
import { DEFAULT_LANDING_CONTENT as content } from '@/features/landing/content'
import type { LandingContent } from '@/features/landing/schemas'
import { PAGE_GUTTER_X } from '@/components/crm/page-gutter'

const plans = [
  {
    id: 'a',
    nome: 'Essencial',
    publico: 'Para começar',
    precoMensal: 0,
    precoAnualMensal: 0,
    precoAnualTotal: 0,
    beneficios: [{ rotulo: 'Atendimento pelo WhatsApp', feature: 'agente_conversas_mes' as const, valor: 5 }, { rotulo: 'Até 100 clientes', feature: 'clientes' as const, valor: 100 }],
    destaque: false,
  },
  { id: 'b', nome: 'Rede', publico: '', precoMensal: 50, precoAnualMensal: 45, precoAnualTotal: 540, beneficios: [{ rotulo: 'Filiais ilimitadas', feature: 'filiais' as const, valor: null }], destaque: true },
]

/** Pagamento indisponível (gateway "Nenhum" ou sem webhook): os cards ficam sem controle. */
const SUBSCRIBE_OFF = { disponivel: false, textoBotao: 'Assinar' }
const SUBSCRIBE_ON = { disponivel: true, textoBotao: 'Quero assinar' }

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  router.push.mockReset()
})

const ctaLinks = () => screen.getAllByRole('link').filter((link) => /Testar agora|Entrar|Acessar meus CRMs/.test(link.textContent ?? '')).map((link) => `${link.textContent?.trim()} → ${link.getAttribute('href')}`)

describe('página de apresentação (ZC-9)', () => {
  it('sem sessão: "Testar agora" (cadastro) e "Entrar" no topo, no início e no convite final; nada de "Acessar meus CRMs"', () => {
    render(<LandingPage signedIn={false} signupOpen plans={plans} subscribe={SUBSCRIBE_OFF} content={content} />)
    const links = ctaLinks()
    expect(links.filter((link) => link === 'Testar agora → /sign-up').length).toBeGreaterThanOrEqual(3)
    expect(links).toContain('Entrar → /sign-in')
    expect(links.some((link) => link.startsWith('Acessar meus CRMs'))).toBe(false)
    expect(within(screen.getByTestId('landing-footer')).getByRole('link', { name: 'Entrar' }).getAttribute('href')).toBe('/sign-in')
  })

  it('com sessão: só "Acessar meus CRMs", levando ao início do app', () => {
    render(<LandingPage signedIn signupOpen plans={plans} subscribe={SUBSCRIBE_OFF} content={content} />)
    const links = ctaLinks()
    expect(links.length).toBeGreaterThanOrEqual(3)
    expect(links.every((link) => link === 'Acessar meus CRMs → /inicio')).toBe(true)
  })

  it('topo, início, recursos, como funciona, planos, convite final e rodapé com os links legais', () => {
    render(<LandingPage signedIn={false} signupOpen plans={plans} subscribe={SUBSCRIBE_OFF} content={content} />)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('Transforme conversas em vendas')
    for (const title of ['Tudo o que sua equipe precisa para vender mais', 'Comece a vender melhor em três passos', 'Escolha o plano ideal para a sua empresa', 'Pronto para vender mais?']) {
      expect(screen.getByRole('heading', { level: 2, name: title })).toBeTruthy()
    }
    expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(expect.arrayContaining(content.recursos.itens.map((item) => item.titulo)))
    const footer = within(screen.getByTestId('landing-footer'))
    expect(footer.getByRole('link', { name: 'Termos de uso' }).getAttribute('href')).toBe('/termos')
    expect(footer.getByRole('link', { name: 'Política de privacidade' }).getAttribute('href')).toBe('/privacidade')
    expect(footer.getByRole('link', { name: 'Exclusão de dados' }).getAttribute('href')).toBe('/exclusao-de-dados')
    expect(footer.getByText(`Zaturno · ${new Date().getFullYear()}`)).toBeTruthy()
  })

  it('partículas (ZC-13): um único fundo fixo da página inteira; rede do início no topo e no convite final', () => {
    render(<LandingPage signedIn={false} signupOpen plans={plans} subscribe={SUBSCRIBE_OFF} content={content} />)
    const dust = screen.getAllByTestId('particles-dust')
    expect(dust).toHaveLength(1)
    expect(dust[0]!.getAttribute('data-id')).toBe('landing-background-particles')
    expect(dust[0]!.getAttribute('data-layer')).toBe('page')
    // Fora do `main`: o fundo não pertence a nenhuma seção (os Planos não montam camada própria).
    expect(screen.getByRole('main').contains(dust[0]!)).toBe(false)
    // Empilhamento: o fundo fixo (sem z-index) vem ANTES do conteúdo no DOM, e o conteúdo é posicionado, então pinta por
    // cima dele; o topo continua fixo acima de tudo.
    const main = screen.getByRole('main')
    const footer = screen.getByTestId('landing-footer')
    const header = screen.getByTestId('landing-header')
    for (const content of [main, footer]) {
      expect(dust[0]!.compareDocumentPosition(content) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      expect(content.classList.contains('relative')).toBe(true)
    }
    expect(header.classList.contains('fixed')).toBe(true)
    expect(header.classList.contains('z-sticky')).toBe(true)
    const constellations = screen.getAllByTestId('particles-constellation').map((el) => el.getAttribute('data-id'))
    expect(constellations).toEqual(['landing-hero-particles', 'landing-cta-particles'])
    const cta = screen.getByRole('heading', { level: 2, name: 'Pronto para vender mais?' }).closest('section')!
    expect(within(cta).getByTestId('particles-constellation').getAttribute('data-id')).toBe('landing-cta-particles')
    expect(screen.queryByTestId('particles-network')).toBeNull()
  })

  it('ZC-23: com o pagamento disponível, só os planos pagos têm o botão (texto da integração); o ciclo leva ao cadastro com volta para /assinar', async () => {
    render(<LandingPage signedIn={false} signupOpen plans={plans} subscribe={SUBSCRIBE_ON} content={content} />)
    const [gratis, rede] = screen.getAllByTestId('landing-plan')
    expect(within(gratis!).queryByRole('button')).toBeNull()
    expect(screen.queryByText('Em desenvolvimento')).toBeNull()
    fireEvent.click(within(rede!).getByRole('button', { name: 'Quero assinar' }))
    const anual = await screen.findByRole('button', { name: 'Assinar o plano Rede, cobrança anual' })
    expect(anual.textContent).toContain('R$ 540 por ano')
    fireEvent.click(anual)
    expect(router.push).toHaveBeenCalledWith(`/sign-up?callbackUrl=${encodeURIComponent('/assinar?plano=b&ciclo=anual')}`)
  })

  it('ZC-23: cadastro fechado leva à entrada; com sessão, direto para /assinar', async () => {
    render(<LandingPage signedIn={false} signupOpen={false} plans={plans} subscribe={SUBSCRIBE_ON} content={content} />)
    fireEvent.click(screen.getByRole('button', { name: 'Quero assinar' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Assinar o plano Rede, cobrança mensal' }))
    expect(router.push).toHaveBeenLastCalledWith(`/sign-in?callbackUrl=${encodeURIComponent('/assinar?plano=b&ciclo=mensal')}`)
    cleanup()
    render(<LandingPage signedIn signupOpen plans={plans} subscribe={SUBSCRIBE_ON} content={content} />)
    fireEvent.click(screen.getByRole('button', { name: 'Quero assinar' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Assinar o plano Rede, cobrança mensal' }))
    expect(router.push).toHaveBeenLastCalledWith('/assinar?plano=b&ciclo=mensal')
  })

  it('planos: preço mensal e anual (ou "Grátis"), rótulos dos benefícios e o selo; sem pagamento disponível, nenhum controle nem selo (ZC-23)', () => {
    render(<LandingPage signedIn={false} signupOpen plans={plans} subscribe={SUBSCRIBE_OFF} content={content} />)
    const cards = screen.getAllByTestId('landing-plan')
    expect(cards).toHaveLength(2)
    const rede = within(cards[1]!)
    expect(rede.getByText('R$ 50/mês')).toBeTruthy()
    expect(rede.getByText('ou R$ 45/mês no plano anual (R$ 540 por ano)')).toBeTruthy()
    expect(rede.getByText('Filiais ilimitadas')).toBeTruthy()
    expect(within(cards[0]!).getByText('Grátis')).toBeTruthy()
    expect(within(cards[0]!).queryByText(/plano anual/)).toBeNull()
    expect(screen.queryByText('Plano padrão')).toBeNull()
    expect(rede.getByText('Mais escolhido')).toBeTruthy()
    expect(rede.queryByText('Em desenvolvimento')).toBeNull()
    expect(rede.queryByRole('button')).toBeNull()
    expect(rede.queryByRole('link')).toBeNull()
    expect(within(cards[0]!).getByText('Atendimento pelo WhatsApp')).toBeTruthy()
  })

  it('sem plano ativo: a seção Planos e a âncora do topo somem', () => {
    render(<LandingPage signedIn={false} signupOpen plans={[]} subscribe={SUBSCRIBE_OFF} content={content} />)
    expect(screen.queryByRole('heading', { name: 'Escolha o plano ideal para a sua empresa' })).toBeNull()
    expect(screen.queryByRole('link', { name: 'Planos' })).toBeNull()
    // O fundo da página continua: ele não depende dos planos.
    expect(screen.getAllByTestId('particles-dust')).toHaveLength(1)
  })

  it('celular: o menu abre e fecha ao escolher uma seção', async () => {
    render(<LandingPage signedIn={false} signupOpen plans={plans} subscribe={SUBSCRIBE_OFF} content={content} />)
    fireEvent.click(screen.getByRole('button', { name: 'Abrir menu' }))
    const menu = document.getElementById('landing-mobile-menu')!
    expect(menu).toBeTruthy()
    // ZC-58: com o grupo Agentes o menu cresceu; ele cabe na altura útil da janela e rola (botões sempre alcançáveis).
    const body = within(menu).getByTestId('landing-mobile-menu-body')
    expect(body.classList.contains('overflow-y-auto')).toBe(true)
    expect(body.getAttribute('style')).toContain('max-height')
    expect(within(body).getByRole('navigation', { name: 'Agentes' })).toBeTruthy()
    expect(within(body).getAllByRole('link', { name: 'Testar agora' })).toHaveLength(1)
    fireEvent.click(within(menu).getByRole('link', { name: 'Recursos' }))
    await waitFor(() => expect(document.getElementById('landing-mobile-menu')).toBeNull())
    expect(screen.getByRole('button', { name: 'Abrir menu' }).getAttribute('aria-expanded')).toBe('false')
  })

  it('arte do início (globo, painel e cartões animados) só monta a partir de lg; no celular nem entra na árvore', () => {
    stubMatchMedia(false)
    render(<LandingPage signedIn={false} signupOpen plans={plans} subscribe={SUBSCRIBE_OFF} content={content} />)
    expect(screen.queryByTestId('landing-hero-art')).toBeNull()
    cleanup()
    stubMatchMedia(true)
    render(<LandingPage signedIn={false} signupOpen plans={plans} subscribe={SUBSCRIBE_OFF} content={content} />)
    expect(screen.getByTestId('landing-hero-art')).toBeTruthy()
  })

  it('respiro lateral padrão do sistema (16, 24 e 32px), sem largura máxima centralizada', () => {
    const { container } = render(<LandingPage signedIn={false} signupOpen plans={plans} subscribe={SUBSCRIBE_OFF} content={content} />)
    const gutters = [...container.querySelectorAll('[class]')].filter((el) => PAGE_GUTTER_X.split(' ').every((cls) => el.classList.contains(cls)))
    // topo, início, recursos, como funciona, planos, convite final e rodapé
    expect(gutters.length).toBeGreaterThanOrEqual(7)
    const classes = [...container.querySelectorAll('[class]')].map((el) => el.getAttribute('class') ?? '').join(' ')
    expect(classes).not.toMatch(/max-w-6xl|sm:px-600/)
  })

  it('ZC-49: no app instalado, a página e o topo fixo ficam fora do notch e da barra de gestos', () => {
    render(<LandingPage signedIn={false} signupOpen plans={plans} subscribe={SUBSCRIBE_OFF} content={content} />)
    expect(screen.getByTestId('landing-page').classList.contains('safe-area')).toBe(true)
    // O topo é fixo (não herda o recuo da página): o fundo cobre o notch e o conteúdo fica abaixo dele.
    const header = screen.getByTestId('landing-header')
    for (const name of ['safe-area-t', 'safe-area-x']) expect(header.classList.contains(name)).toBe(true)
  })

  it('o logo do topo e o do rodapé levam à página de apresentação', () => {
    render(<LandingPage signedIn signupOpen plans={plans} subscribe={SUBSCRIBE_OFF} content={content} />)
    const logos = screen.getAllByRole('link', { name: 'Zaturno CRM: página inicial' })
    expect(logos).toHaveLength(2)
    expect(within(screen.getByTestId('landing-header')).getByRole('link', { name: 'Zaturno CRM: página inicial' }).getAttribute('href')).toBe('/')
    expect(within(screen.getByTestId('landing-footer')).getByRole('link', { name: 'Zaturno CRM: página inicial' }).getAttribute('href')).toBe('/')
  })

  it('página da plataforma no tema escuro (nunca a marca de uma empresa)', () => {
    render(<LandingPage signedIn={false} signupOpen plans={plans} subscribe={SUBSCRIBE_OFF} content={content} />)
    const root = screen.getByTestId('landing-page')
    expect(root.getAttribute('data-theme')).toBe('dark')
    expect(root.getAttribute('data-brand')).toBe('zaturno')
  })

  it('ZC-14: seções do meio na ordem publicada; menu do topo na mesma ordem, com os nomes da integração', () => {
    const custom: LandingContent = {
      ...content,
      recursos: { ...content.recursos, rotuloMenu: 'O que faz' },
      secoes: [
        { id: 'planos', visivel: true },
        { id: 'convite', visivel: true },
        { id: 'recursos', visivel: true },
        { id: 'como-funciona', visivel: true },
      ],
    }
    render(<LandingPage signedIn={false} signupOpen plans={plans} subscribe={SUBSCRIBE_OFF} content={custom} />)
    const titles = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)
    expect(titles).toEqual([content.planos.titulo, content.convite.titulo, content.recursos.titulo, content.passos.titulo])
    const nav = within(screen.getAllByRole('navigation', { name: 'Seções' })[0]!).getAllByRole('link').map((link) => `${link.textContent} ${link.getAttribute('href')}`)
    expect(nav).toEqual(['Planos #planos', 'O que faz #recursos', 'Como funciona #como-funciona'])
  })

  it('ZC-14: seção escondida some da página e do menu; Planos escondido mesmo com planos ativos', () => {
    const custom: LandingContent = { ...content, secoes: content.secoes.map((section) => ({ ...section, visivel: section.id !== 'como-funciona' && section.id !== 'planos' })) }
    render(<LandingPage signedIn={false} signupOpen plans={plans} subscribe={SUBSCRIBE_OFF} content={custom} />)
    expect(screen.queryByRole('heading', { name: content.passos.titulo })).toBeNull()
    expect(screen.queryByRole('heading', { name: content.planos.titulo })).toBeNull()
    expect(screen.queryByRole('link', { name: 'Como funciona' })).toBeNull()
    expect(screen.queryByRole('link', { name: 'Planos' })).toBeNull()
    expect(screen.getByRole('heading', { name: content.recursos.titulo })).toBeTruthy()
  })

  it('ZC-14: rede de partículas do início desligada: só o fundo da página e a rede do convite final', () => {
    render(<LandingPage signedIn={false} signupOpen plans={plans} subscribe={SUBSCRIBE_OFF} content={{ ...content, particulas: { redeNoInicio: false } }} />)
    expect(screen.getAllByTestId('particles-constellation').map((el) => el.getAttribute('data-id'))).toEqual(['landing-cta-particles'])
    expect(screen.getAllByTestId('particles-dust')).toHaveLength(1)
  })

  it('ZC-14: textos publicados — título, botões, destaques (lista vazia some) e rodapé', () => {
    const custom: LandingContent = {
      ...content,
      botoes: { testarAgora: 'Começar grátis', entrar: 'Já tenho conta', acessarMeusCrms: 'Meus CRMs' },
      inicio: { ...content.inicio, titulo: 'Venda mais,', destaques: [] },
      rodape: { frase: 'Frase nova do rodapé.' },
    }
    render(<LandingPage signedIn={false} signupOpen plans={plans} subscribe={SUBSCRIBE_OFF} content={custom} />)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('Venda mais,')
    expect(screen.getAllByRole('link', { name: 'Começar grátis' })[0]!.getAttribute('href')).toBe('/sign-up')
    expect(within(screen.getByTestId('landing-footer')).getByRole('link', { name: 'Já tenho conta' }).getAttribute('href')).toBe('/sign-in')
    expect(within(screen.getByTestId('landing-footer')).getByText('Frase nova do rodapé.')).toBeTruthy()
    expect(screen.queryByRole('list', { name: 'Destaques' })).toBeNull()
  })

  it('ZC-58: menu "Agentes" no topo (abre e fecha com Esc) e no rodapé, com as 4 páginas e os nomes publicados', async () => {
    const custom: LandingContent = { ...content, agentes: { ...content.agentes, menu: { rotulo: 'Conheça os agentes' } } }
    render(<LandingPage signedIn={false} signupOpen plans={plans} subscribe={SUBSCRIBE_OFF} content={custom} />)
    const expected = ['Agente Atendente /agente-atendente', 'Agente Classificador /agente-classificador', 'Agente Assistente /agente-assistente', 'Agente Garimpeiro /agente-garimpeiro']
    const footerNav = within(screen.getByTestId('landing-footer')).getByRole('navigation', { name: 'Conheça os agentes' })
    expect(within(footerNav).getAllByRole('link').map((link) => `${link.textContent} ${link.getAttribute('href')}`)).toEqual(expected)
    const header = within(screen.getByTestId('landing-header'))
    const trigger = header.getByRole('button', { name: 'Conheça os agentes' })
    expect(trigger.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(trigger)
    expect(trigger.getAttribute('aria-expanded')).toBe('true')
    const panel = document.getElementById(trigger.getAttribute('aria-controls')!)!
    expect(within(panel).getAllByRole('link').map((link) => `${link.textContent} ${link.getAttribute('href')}`)).toEqual(expected)
    // Na landing, nenhuma página de agente está marcada como a atual.
    expect(within(panel).getAllByRole('link').some((link) => link.hasAttribute('aria-current'))).toBe(false)
    fireEvent.keyDown(document, { key: 'Escape' })
    await waitFor(() => expect(trigger.getAttribute('aria-expanded')).toBe('false'))
  })

  it('ZC-61: o destaque publicado envolve o botão "Agentes" do topo; desligado, nada em volta', async () => {
    const view = render(<LandingPage signedIn={false} signupOpen plans={plans} subscribe={SUBSCRIBE_OFF} content={content} />)
    const header = within(screen.getByTestId('landing-header'))
    expect(header.getByTestId('agents-highlight').contains(header.getByRole('button', { name: 'Agentes' }))).toBe(true)
    view.unmount()
    render(<LandingPage signedIn={false} signupOpen plans={plans} subscribe={SUBSCRIBE_OFF} content={{ ...content, destaqueAgentes: { ...content.destaqueAgentes, ativo: false } }} />)
    expect(screen.queryByTestId('agents-highlight')).toBeNull()
    expect(screen.queryByTestId('agents-highlight-dot')).toBeNull()
  })
})
