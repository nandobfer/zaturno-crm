/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { tabRouter } from '../../helpers/tab-route'

const mocks = vi.hoisted(() => ({ overview: vi.fn(), version: vi.fn(), fetchVersion: vi.fn(), publish: vi.fn(), perms: new Set<string>() }))

vi.mock('framer-motion', async () => (await import('../../helpers/framer-motion')).framerMotionMock())
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ can: (key: string) => mocks.perms.has(key) }) }))
vi.mock('@/features/layout/hooks/useUnsavedChangesGuard', () => ({
  useUnsavedChangesGuard: () => ({ guard: (action: () => void) => action(), dialog: { open: false, saving: false, onContinue: vi.fn(), onDiscard: vi.fn() } }),
}))
vi.mock('next/navigation', async () => (await import('../../helpers/tab-route')).nextNavigationMock())
vi.mock('@/features/landing/hooks/useLandingRealtime', () => ({ useLandingRealtime: vi.fn() }))
vi.mock('@/features/landing/hooks/useLanding', () => ({
  useLandingOverview: () => mocks.overview(),
  useLandingVersion: (versao: number | null) => mocks.version(versao),
  useFetchLandingVersion: () => mocks.fetchVersion,
  usePublishLanding: () => ({ mutateAsync: mocks.publish, isPending: false }),
}))

import { LandingPageCard } from '@/features/integrations/components/landing/LandingPageCard'
import { DEFAULT_LANDING_CONTENT as content } from '@/features/landing/content'
import type { LandingContent } from '@/features/landing/schemas'
import { landingErrorTabs } from '@/features/integrations/components/landing/landing-form'

const version = (versao: number, conteudo: LandingContent) => ({ versao, publicadoEm: '2026-11-21T12:00:00.000Z', publicadoPor: 'u1', publicadoPorNome: 'Ana', notas: '', conteudo })
const v1 = version(1, { ...content, convite: { ...content.convite, titulo: 'Convite da versão 1' } })
const v2 = version(2, { ...content, convite: { ...content.convite, titulo: 'Convite da versão 2' } })
const loaded = (vigente: ReturnType<typeof version> | null, historico = vigente ? [vigente] : []) => ({
  data: { vigente, historico: historico.map(({ conteudo: _c, ...rest }) => rest) },
  isLoading: false,
  isError: false,
  refetch: vi.fn(),
})

beforeEach(() => {
  tabRouter.reset('/administracao/integracoes/landing/secoes')
  mocks.perms = new Set(['integrations.landing.view', 'integrations.landing.edit'])
  mocks.overview.mockReturnValue(loaded(v2, [v2, v1]))
  mocks.version.mockReturnValue({ data: undefined, isError: false })
  mocks.fetchVersion.mockResolvedValue(v1)
  mocks.publish.mockResolvedValue({ versao: 3 })
})
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

const openTab = (name: string) => {
  const tab = screen.getByRole('tab', { name })
  fireEvent.mouseDown(tab)
  fireEvent.click(tab)
}
const publishButton = () => screen.getByRole('button', { name: 'Publicar nova versão' })
const confirmPublish = async () => {
  fireEvent.click(publishButton())
  const dialog = await screen.findByRole('alertdialog').catch(() => screen.findByRole('dialog'))
  fireEvent.click(within(dialog).getByRole('button', { name: 'Publicar' }))
  await waitFor(() => expect(mocks.publish).toHaveBeenCalledTimes(1))
  return mocks.publish.mock.calls[0]![0] as { conteudo: LandingContent; notas: string }
}

describe('integração Landing Page (ZC-14)', () => {
  it('carregando: esqueleto; erro: mensagem com "Tentar novamente"', () => {
    mocks.overview.mockReturnValue({ data: undefined, isLoading: true, isError: false, refetch: vi.fn() })
    const view = render(<LandingPageCard />)
    expect(screen.queryByRole('button', { name: 'Publicar nova versão' })).toBeNull()
    view.unmount()
    const refetch = vi.fn()
    mocks.overview.mockReturnValue({ data: undefined, isLoading: false, isError: true, error: new Error('x'), refetch })
    render(<LandingPageCard />)
    expect(screen.getByText('Não foi possível carregar a página de apresentação')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Tentar novamente/ }))
    expect(refetch).toHaveBeenCalled()
  })

  it('sem permissão de ver: nada; só ver: a leitura da vigente, sem editor nem "Restaurar"', () => {
    mocks.perms = new Set()
    const view = render(<LandingPageCard />)
    expect(view.container.textContent).toBe('')
    view.unmount()
    mocks.perms = new Set(['integrations.landing.view'])
    render(<LandingPageCard />)
    expect(screen.getByTestId('landing-version-preview').textContent).toContain('Convite da versão 2')
    expect(screen.queryByRole('button', { name: 'Publicar nova versão' })).toBeNull()
    expect(screen.queryByRole('button', { name: /Restaurar a versão/ })).toBeNull()
    expect(screen.getByRole('button', { name: 'Ver versão 1' })).toBeTruthy()
  })

  it('sem alteração, publicar fica desligado; editar um texto e publicar com confirmação envia o conteúdo inteiro', async () => {
    render(<LandingPageCard />)
    expect(publishButton().hasAttribute('disabled')).toBe(true)
    openTab('Convite final')
    fireEvent.change(await screen.findByLabelText('Título'), { target: { value: 'Bora vender?' } })
    await waitFor(() => expect(publishButton().hasAttribute('disabled')).toBe(false))
    const sent = await confirmPublish()
    expect(sent.conteudo.convite.titulo).toBe('Bora vender?')
    expect(sent.conteudo.recursos).toEqual(content.recursos)
  })

  it('seções: esconder uma e desligar a rede do início entram na versão publicada', async () => {
    render(<LandingPageCard />)
    fireEvent.click(screen.getByRole('switch', { name: 'Mostrar a seção Como funciona' }))
    fireEvent.click(screen.getByRole('switch', { name: /Rede de partículas no início/ }))
    await waitFor(() => expect(publishButton().hasAttribute('disabled')).toBe(false))
    const sent = await confirmPublish()
    expect(sent.conteudo.secoes.find((section) => section.id === 'como-funciona')).toEqual({ id: 'como-funciona', visivel: false })
    expect(sent.conteudo.particulas.redeNoInicio).toBe(false)
  })

  it('restaurar a versão 1 leva o conteúdo dela ao rascunho; "Voltar para a vigente" descarta sem publicar', async () => {
    render(<LandingPageCard />)
    fireEvent.click(screen.getByRole('button', { name: 'Restaurar a versão 1 no rascunho' }))
    expect(await screen.findByText(/Rascunho com o conteúdo da versão 1/)).toBeTruthy()
    expect(mocks.fetchVersion).toHaveBeenCalledWith(1)
    openTab('Convite final')
    expect(((await screen.findByLabelText('Título')) as HTMLInputElement).value).toBe('Convite da versão 1')
    fireEvent.click(screen.getByRole('button', { name: 'Voltar para a vigente' }))
    await waitFor(() => expect((screen.getByLabelText('Título') as HTMLInputElement).value).toBe('Convite da versão 2'))
    expect(screen.queryByText(/Rascunho com o conteúdo da versão 1/)).toBeNull()
    expect(mocks.publish).not.toHaveBeenCalled()
  })

  it('restaurar e publicar gera a versão seguinte com o conteúdo antigo', async () => {
    render(<LandingPageCard />)
    fireEvent.click(screen.getByRole('button', { name: 'Restaurar a versão 1 no rascunho' }))
    await screen.findByText(/Rascunho com o conteúdo da versão 1/)
    const sent = await confirmPublish()
    expect(sent.conteudo).toEqual(v1.conteudo)
  })

  it('sem versão publicada: parte do conteúdo de fábrica e o histórico avisa que nada foi publicado', () => {
    mocks.overview.mockReturnValue(loaded(null))
    render(<LandingPageCard />)
    expect(screen.getByText('Nenhuma versão publicada')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Voltar para o de fábrica' }).hasAttribute('disabled')).toBe(true)
  })
})

describe('páginas dos agentes (ZC-58)', () => {
  const field = (id: string) => document.getElementById(id) as HTMLInputElement

  it('uma aba por agente, no caminho; editar um texto do agente entra no conteúdo publicado', async () => {
    tabRouter.reset('/administracao/integracoes/landing/agente-garimpeiro')
    render(<LandingPageCard />)
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(expect.arrayContaining(['Agente Atendente', 'Agente Classificador', 'Agente Assistente', 'Agente Garimpeiro']))
    expect(screen.getByText('/agente-garimpeiro')).toBeTruthy()
    fireEvent.change(field('landing-conteudo-agentes-garimpeiro-convite-titulo'), { target: { value: 'Garimpe clientes hoje' } })
    fireEvent.change(field('landing-conteudo-agentes-garimpeiro-demonstracao-roteiro-busca'), { target: { value: 'Oficinas em Curitiba' } })
    await waitFor(() => expect(publishButton().hasAttribute('disabled')).toBe(false))
    const sent = await confirmPublish()
    expect(sent.conteudo.agentes.garimpeiro.convite.titulo).toBe('Garimpe clientes hoje')
    expect(sent.conteudo.agentes.garimpeiro.demonstracao.roteiro.busca).toBe('Oficinas em Curitiba')
    expect(sent.conteudo.agentes.atendente).toEqual(content.agentes.atendente)
  })

  it('roteiro da conversa: adicionar mensagem com o autor escolhido; remover travado no mínimo de 2', async () => {
    tabRouter.reset('/administracao/integracoes/landing/agente-atendente')
    const short = { ...content, agentes: { ...content.agentes, atendente: { ...content.agentes.atendente, demonstracao: { ...content.agentes.atendente.demonstracao, roteiro: { contato: 'Ana', mensagens: content.agentes.atendente.demonstracao.roteiro.mensagens.slice(0, 2) } } } } }
    mocks.overview.mockReturnValue(loaded(version(2, short)))
    render(<LandingPageCard />)
    const locked = screen.getAllByRole('button', { name: 'Mantenha ao menos 2 mensagens' })
    expect(locked).toHaveLength(2)
    expect(locked.every((button) => button.hasAttribute('disabled'))).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar mensagem' }))
    fireEvent.change(await screen.findByLabelText('Texto da mensagem 3'), { target: { value: 'Pode me passar o preço?' } })
    await waitFor(() => expect(publishButton().hasAttribute('disabled')).toBe(false))
    const sent = await confirmPublish()
    expect(sent.conteudo.agentes.atendente.demonstracao.roteiro.mensagens.at(-1)).toMatchObject({ autor: 'cliente', texto: 'Pode me passar o preço?' })
  })

  it('nome do menu Agentes fica na aba Seções e entra na versão publicada', async () => {
    render(<LandingPageCard />)
    fireEvent.change(screen.getByLabelText('Nome do menu das páginas dos agentes'), { target: { value: 'Nossos agentes' } })
    await waitFor(() => expect(publishButton().hasAttribute('disabled')).toBe(false))
    expect((await confirmPublish()).conteudo.agentes.menu.rotulo).toBe('Nossos agentes')
  })

  it('erro numa página de agente aponta a aba do agente; o do menu, a aba Seções', () => {
    const errors = { conteudo: { agentes: { assistente: { convite: { titulo: { type: 'too_small', message: 'Informe o título' } } }, menu: { rotulo: { type: 'too_small' } } }, rodape: { frase: { type: 'too_small' } } } }
    expect(landingErrorTabs(errors as never)).toEqual(['secoes', 'agente-assistente', 'rodape'])
  })
})

describe('destaque do botão Agentes (ZC-61)', () => {
  const previewLayer = () => within(screen.getByTestId('landing-highlight-preview')).getByRole('group', { name: 'Prévia do botão Agentes' }).querySelector('[data-agents-highlight]')

  it('aba própria no caminho; a prévia reage ao efeito escolhido e a escolha entra na versão publicada', async () => {
    tabRouter.reset('/administracao/integracoes/landing/destaque')
    render(<LandingPageCard />)
    expect(screen.getByRole('tab', { name: 'Destaque do topo' })).toBeTruthy()
    await waitFor(() => expect(previewLayer()?.getAttribute('data-agents-highlight')).toBe('aura'))
    // O mock do framer-motion pede movimento reduzido: a prévia mostra o realce parado e avisa.
    expect(screen.getByText(/pede movimento reduzido/)).toBeTruthy()
    fireEvent.click(screen.getByRole('radio', { name: 'Anel' }))
    await waitFor(() => expect(previewLayer()?.getAttribute('data-agents-highlight')).toBe('anel'))
    fireEvent.click(screen.getByRole('radio', { name: 'Sem parar' }))
    await waitFor(() => expect(document.getElementById('landing-destaque-pulsos')).toBeNull())
    fireEvent.click(screen.getByRole('radio', { name: 'Roxo' }))
    const sent = await confirmPublish()
    expect(sent.conteudo.destaqueAgentes).toEqual({ ...content.destaqueAgentes, efeito: 'anel', repeticao: 'continua', cor: 'descoberta' })
  })

  it('desligar: a prévia volta ao botão de sempre, os campos ficam desabilitados e o desligado é publicado', async () => {
    tabRouter.reset('/administracao/integracoes/landing/destaque')
    render(<LandingPageCard />)
    fireEvent.click(screen.getByRole('switch', { name: /Destacar o botão Agentes/ }))
    await waitFor(() => expect(previewLayer()).toBeNull())
    expect(screen.getByText('Desligado: o botão fica como sempre foi.')).toBeTruthy()
    expect((screen.getByRole('radio', { name: 'Aura' }) as HTMLButtonElement).disabled).toBe(true)
    expect((document.getElementById('landing-destaque-atrasoSegundos') as HTMLInputElement).disabled).toBe(true)
    expect((await confirmPublish()).conteudo.destaqueAgentes.ativo).toBe(false)
  })

  it('número de vezes fora do limite é recusado com mensagem; o erro do bloco aponta a aba Destaque do topo', async () => {
    tabRouter.reset('/administracao/integracoes/landing/destaque')
    render(<LandingPageCard />)
    fireEvent.change(document.getElementById('landing-destaque-pulsos')!, { target: { value: '11' } })
    expect(await screen.findByText('Use de 1 a 10 vezes')).toBeTruthy()
    expect(landingErrorTabs({ conteudo: { destaqueAgentes: { pulsos: { type: 'too_big' } } } } as never)).toEqual(['destaque'])
  })

  it('o resumo da versão mostra o destaque', () => {
    mocks.perms = new Set(['integrations.landing.view'])
    render(<LandingPageCard />)
    expect(screen.getByTestId('landing-version-preview').textContent).toContain('Destaque do topo: Aura, média, neon, 3 vezes, também no celular')
  })
})

describe('partes da página no caminho (ZC-27)', () => {
  it('trocar de parte muda o caminho; o endereço antigo ?aba= redireciona', async () => {
    mocks.perms = new Set(['integrations.landing.view', 'integrations.landing.edit'])
    mocks.overview.mockReturnValue(loaded(null))
    tabRouter.reset('/administracao/integracoes/landing/secoes')
    render(<LandingPageCard />)
    const rodape = await screen.findByRole('tab', { name: 'Rodapé' })
    fireEvent.mouseDown(rodape)
    expect(tabRouter.replace).toHaveBeenCalledWith('/administracao/integracoes/landing/rodape')
    cleanup()
    tabRouter.reset('/administracao/integracoes/landing?aba=convite')
    render(<LandingPageCard />)
    await waitFor(() => expect(tabRouter.replace).toHaveBeenCalledWith('/administracao/integracoes/landing/convite'))
  })
})
