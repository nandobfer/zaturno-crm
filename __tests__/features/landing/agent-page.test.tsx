/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'

// O canvas tem teste próprio (`landing-particles.test.tsx`); aqui só a página.
vi.mock('@/features/landing/components/particles/LandingParticles', () => ({
  LandingParticles: ({ id, variant, layer = 'block' }: { id: string; variant: string; layer?: string }) => <div data-testid={`particles-${variant}`} data-id={id} data-layer={layer} />,
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))

const motion = vi.hoisted(() => ({ reduced: false }))
vi.mock('framer-motion', async (importOriginal) => {
  const actual = await importOriginal<typeof import('framer-motion')>()
  return { ...actual, useReducedMotion: () => motion.reduced }
})

import { AgentPage } from '@/features/landing/components/agents/AgentPage'
import { LANDING_AGENT_IDS, type LandingAgentId } from '@/features/landing/agents'
import { DEFAULT_LANDING_CONTENT as content } from '@/features/landing/content'
import { PAGE_GUTTER_X } from '@/components/crm/page-gutter'
import { stubMatchMedia } from '../../helpers/hero-particles'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  motion.reduced = false
})

const renderPage = (agent: LandingAgentId, props: { signedIn?: boolean; signupOpen?: boolean; data?: typeof content } = {}) =>
  render(<AgentPage agent={agent} signedIn={props.signedIn ?? false} signupOpen={props.signupOpen ?? true} content={props.data ?? content} />)

/** Textos do roteiro de cada demonstração (todos precisam estar no HTML, para buscadores e leitores de tela). */
function scriptTexts(agent: LandingAgentId): string[] {
  const { agentes } = content
  if (agent === 'atendente') return [agentes.atendente.demonstracao.roteiro.contato, ...agentes.atendente.demonstracao.roteiro.mensagens.map((m) => m.texto)]
  if (agent === 'classificador') return agentes.classificador.demonstracao.roteiro.clientes.flatMap((c) => [c.nome, c.classe, c.sinal])
  if (agent === 'assistente') {
    const [first] = agentes.assistente.demonstracao.roteiro.cenas
    return [first!.pedido, ...first!.acoes.map((a) => a.texto), first!.resposta]
  }
  const script = agentes.garimpeiro.demonstracao.roteiro
  return [script.busca, ...script.candidatas.flatMap((c) => [c.nome, c.local]), script.resultado.titulo, script.resultado.texto]
}

describe('páginas dos agentes (ZC-58)', () => {
  it.each(LANDING_AGENT_IDS)('%s: início, demonstração, como funciona, recursos e convite final com os textos publicados', (agent) => {
    renderPage(agent)
    const page = content.agentes[agent]
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(`${page.inicio.titulo} ${page.inicio.destaque}`)
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([page.demonstracao.titulo, page.passos.titulo, page.recursos.titulo, page.convite.titulo])
    const h3 = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)
    expect(h3).toEqual(expect.arrayContaining([...page.passos.itens.map((item, index) => `${index + 1}. ${item.titulo}`), ...page.recursos.itens.map((item) => item.titulo)]))
    const demo = screen.getByRole('figure')
    for (const text of scriptTexts(agent)) expect(within(demo).getAllByText(text).length, text).toBeGreaterThan(0)
    expect(within(demo).getByText(page.demonstracao.descricao).tagName).toBe('FIGCAPTION')
    expect(screen.getByTestId(`agent-page-${agent}`).getAttribute('data-theme')).toBe('dark')
  })

  it('menu do topo: âncoras da página e o menu Agentes com a página aberta marcada; rodapé com as 4 páginas', () => {
    renderPage('classificador')
    const header = within(screen.getByTestId('landing-header'))
    const nav = within(header.getAllByRole('navigation', { name: 'Seções' })[0]!).getAllByRole('link').map((link) => `${link.textContent} ${link.getAttribute('href')}`)
    expect(nav).toEqual(['Demonstração #demonstracao', 'Como funciona #como-funciona', 'Recursos #recursos'])
    const footerLinks = within(within(screen.getByTestId('landing-footer')).getByRole('navigation', { name: 'Agentes' })).getAllByRole('link')
    expect(footerLinks.filter((link) => link.getAttribute('aria-current') === 'page').map((link) => link.getAttribute('href'))).toEqual(['/agente-classificador'])
    for (const id of ['demonstracao', 'como-funciona', 'recursos']) expect(document.getElementById(id)).toBeTruthy()
  })

  it('ZC-61: o destaque do botão "Agentes" vale também nas páginas dos agentes', async () => {
    renderPage('atendente', { data: { ...content, destaqueAgentes: { ...content.destaqueAgentes, efeito: 'sublinhado', repeticao: 'continua' } } })
    const header = within(screen.getByTestId('landing-header'))
    expect(header.getByTestId('agents-highlight').contains(header.getByRole('button', { name: 'Agentes' }))).toBe(true)
    await waitFor(() => expect(document.querySelector('[data-agents-highlight="sublinhado"]')).not.toBeNull())
  })

  it('botões pela sessão (decidida no servidor): sem sessão "Testar agora" → cadastro; com sessão só "Acessar meus CRMs"', () => {
    renderPage('garimpeiro', { signupOpen: false })
    const hrefs = (name: string) => screen.getAllByRole('link', { name }).map((link) => link.getAttribute('href'))
    expect(hrefs('Testar agora').every((href) => href === '/sign-in')).toBe(true)
    cleanup()
    renderPage('garimpeiro', { signupOpen: true })
    expect(hrefs('Testar agora').length).toBeGreaterThanOrEqual(3)
    expect(hrefs('Testar agora').every((href) => href === '/sign-up')).toBe(true)
    cleanup()
    renderPage('garimpeiro', { signedIn: true })
    expect(screen.queryByRole('link', { name: 'Testar agora' })).toBeNull()
    expect(hrefs('Acessar meus CRMs').every((href) => href === '/inicio')).toBe(true)
  })

  it('partículas: um único fundo fixo e só a rede do convite final (o início do agente não monta rede própria)', () => {
    renderPage('atendente')
    expect(screen.getAllByTestId('particles-dust').map((el) => el.getAttribute('data-layer'))).toEqual(['page'])
    expect(screen.getAllByTestId('particles-constellation').map((el) => el.getAttribute('data-id'))).toEqual(['landing-cta-particles'])
  })

  it('arte do início só a partir de lg; no Assistente, o emblema é a marca da plataforma', () => {
    stubMatchMedia(false)
    renderPage('assistente')
    expect(screen.queryByTestId('agent-hero-art')).toBeNull()
    cleanup()
    stubMatchMedia(true)
    renderPage('assistente')
    const art = screen.getByTestId('agent-hero-art')
    expect(art.getAttribute('aria-hidden')).toBe('true')
    expect(within(art).getByTestId('assistant-mark')).toBeTruthy()
  })

  it('textos publicados chegam à página (nada fixo no código)', () => {
    const data = structuredClone(content)
    data.agentes.atendente.inicio.destaque = 'trecho novo.'
    data.agentes.atendente.demonstracao.roteiro.mensagens[0]!.texto = 'Mensagem publicada'
    data.agentes.atendente.convite.titulo = 'Convite do agente'
    data.agentes.atendente.inicio.destaques = []
    renderPage('atendente', { data })
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('trecho novo.')
    expect(screen.getByText('Mensagem publicada')).toBeTruthy()
    expect(screen.getByRole('heading', { level: 2, name: 'Convite do agente' })).toBeTruthy()
    expect(screen.queryByRole('list', { name: 'Destaques' })).toBeNull()
  })

  it('movimento reduzido: a demonstração aparece no estado final (o Assistente mostra todas as cenas)', () => {
    motion.reduced = true
    renderPage('assistente')
    const demo = screen.getByRole('figure')
    for (const scene of content.agentes.assistente.demonstracao.roteiro.cenas) expect(within(demo).getByText(scene.resposta)).toBeTruthy()
  })

  it('respiro lateral padrão em todas as seções, sem largura máxima centralizada na raiz', () => {
    const { container } = renderPage('garimpeiro')
    const gutters = [...container.querySelectorAll('[class]')].filter((el) => PAGE_GUTTER_X.split(' ').every((cls) => el.classList.contains(cls)))
    // topo, início, demonstração, como funciona, recursos, convite final e rodapé
    expect(gutters.length).toBeGreaterThanOrEqual(7)
    expect(screen.getByTestId('agent-page-garimpeiro').className).not.toMatch(/max-w-|mx-auto/)
  })
})
