/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { framerMotionMock } from '../../helpers/framer-motion'

/** Assistente na edição com aprovação (#293): alteração de campanha em andamento e edição em aprovação. */

const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn(), replace: vi.fn(), push: vi.fn(), can: vi.fn<(permission: string) => boolean>(() => true) }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn(), info: vi.fn() } }))
vi.mock('next/navigation', () => ({
  useParams: () => ({ slug: 'acme' }),
  useRouter: () => ({ replace: mocks.replace, push: mocks.push }),
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('@/lib/api', () => ({
  api: { get: mocks.get, post: mocks.post, patch: mocks.patch, delete: mocks.delete },
  apiErrorMessage: (error: { message?: string }, fallback: string) => error?.message ?? fallback,
}))
vi.mock('@/features/users/hooks/usePermissions', () => ({
  usePermissions: () => ({ userId: 'u1', isLoading: false, can: mocks.can, canAny: () => true, canAll: () => true }),
}))
vi.mock('@/features/users/hooks/useCurrentUser', () => ({
  useCurrentUser: () => ({ data: { _id: 'u1', nome: 'Ana', empresas: [{ slug: 'acme', nome: 'Acme Pneus' }] } }),
}))
vi.mock('@/lib/pusher/useCompanyRealtime', () => ({ useCompanyRealtime: vi.fn() }))

import { CampaignWizard } from '@/features/campaigns/components/wizard/CampaignWizard'
import { NavigationGuardProvider } from '@/features/layout/components/NavigationGuardProvider'
import { DEFAULT_CAMPAIGN } from '@/features/campaigns/schemas'
import type { CampaignDetailDto } from '@/features/campaigns/types'

const ok = (data: unknown) => Promise.resolve({ data: { success: true, data } })
const DAY = 86_400_000
const day = (offset: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(Date.now() + offset * DAY))

function routeGet(url: string) {
  if (url.endsWith('/campaigns/whatsapp-templates')) return ok({ registrationId: 'reg-1', isGlobalWaba: false, numero: 'Acme Vendas', templates: [], lastSyncedAt: null, syncError: null })
  if (url.endsWith('/recipients')) return ok({ destinatarios: [], proximo: null })
  if (url.endsWith('/campaigns/channel-limit')) return ok({ registrationId: 'reg-1', numero: 'Acme Vendas', tier: 'TIER_1K', limite: 1000 })
  if (url.endsWith('/offers')) return ok({ items: [], total: 0, tipos: [], ultimaCarga: null })
  return ok([])
}

const running = (over: Partial<CampaignDetailDto> = {}): CampaignDetailDto => ({
  id: 'c1', codigo: 'CMP-0001', nome: 'Safra', objetivo: '', status: 'em_disparo', oferta: null,
  ofertaModo: 'nenhuma', produtosAvulsos: 0, periodo: { inicio: day(-2), fim: day(30) }, criadaPor: { id: 'u2', nome: 'Bruno' }, aprovacaoResumo: null,
  publicoEstimado: { contatos: 10, clientes: 8 }, agendaInicio: null, terminoPrevisto: null,
  disparo: {
    iniciadoEm: null, concluidoEm: null, leads: 0,
  },
  submetidaPor: null, criadaEm: '2026-09-01T00:00:00Z',
  input: {
    ...DEFAULT_CAMPAIGN,
    nome: 'Safra',
    oferta: { modo: 'nenhuma', productIds: [] },
    template: { templateId: 'tpl-1', nome: 'oferta_safra', idioma: 'pt_BR', categoria: 'MARKETING', variaveis: {}, midiaCabecalho: null },
    periodo: { inicio: day(-2), fim: day(30) },
    agenda: { ...DEFAULT_CAMPAIGN.agenda, inicio: new Date(`${day(-2)}T12:00:00Z`) },
  },
  exclusoes: { foraFiliais: 0, foraLista: 0, foraFiltros: 0, semWhatsapp: 0, optOut: 0 }, plano: null, templateEnviado: 'oferta_safra', textoEnviado: 'Olá',
  aprovacao: [], historico: [], regras: '', statusGravado: 'em_disparo',
  podeEditar: false, modoEdicao: 'alteracao', motivoBloqueioEdicao: null, versao: null, alteracao: null, alteracaoPendente: null,
  ...over,
})

function renderWizard(campaign: CampaignDetailDto, editing = false) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <CampaignWizard campaign={campaign} editing={editing} />
    </QueryClientProvider>,
  )
}

const goToConfirm = async () => {
  fireEvent.click(screen.getByRole('button', { name: 'Etapa 5: Confirmar' }))
  await waitFor(() => expect(screen.getByText(/Etapa 5 de 5/)).toBeTruthy())
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.can.mockImplementation(() => true)
  mocks.get.mockImplementation(routeGet)
  mocks.post.mockImplementation(() => ok(running()))
})
afterEach(() => cleanup())

describe('alteração de campanha em andamento (#293)', { timeout: 15_000 }, () => {
  it('sem Editar, a campanha em envio fica em leitura e oferece o Editar', () => {
    renderWizard(running())
    expect(screen.getByRole('link', { name: /Editar/ }).getAttribute('href')).toBe('/acme/campanhas/c1?editar=1')
    expect((screen.getByLabelText(/^Nome da campanha/) as HTMLInputElement).disabled).toBe(true)
    expect(screen.getByText(/use Editar: a alteração passa por aprovação/)).toBeTruthy()
  })

  it('no Editar, só os campos liberados abrem; sem diferença não envia; o envio leva só os campos da alteração', async () => {
    renderWizard(running(), true)
    expect(screen.getByText(/Você está alterando uma campanha em andamento/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Salvar rascunho/ })).toBeNull()
    const nome = screen.getByLabelText(/^Nome da campanha/) as HTMLInputElement
    expect(nome.disabled).toBe(false)

    await goToConfirm()
    const send = screen.getByRole('button', { name: /Enviar alteração para aprovação/ }) as HTMLButtonElement
    expect(send.disabled).toBe(true)
    expect(send.getAttribute('title')).toBe('Altere ao menos um campo para enviar a alteração.')

    fireEvent.click(screen.getByRole('button', { name: 'Etapa 1: Segmento' }))
    await waitFor(() => expect(screen.getByText(/Etapa 1 de 5/)).toBeTruthy())
    fireEvent.change(screen.getByLabelText(/^Nome da campanha/), { target: { value: 'Safra estendida' } })
    await goToConfirm()
    await waitFor(() => expect((screen.getByRole('button', { name: /Enviar alteração para aprovação/ }) as HTMLButtonElement).disabled).toBe(false))
    fireEvent.click(screen.getByRole('button', { name: /Enviar alteração para aprovação/ }))

    await waitFor(() => expect(mocks.post).toHaveBeenCalledWith('/acme/campaigns/c1/change', expect.objectContaining({ nome: 'Safra estendida', periodo: { fim: day(30) } })))
    const body = mocks.post.mock.calls.find(([url]) => url === '/acme/campaigns/c1/change')![1] as Record<string, unknown>
    expect(Object.keys(body).sort()).toEqual(['agenda', 'alocacao', 'metas', 'nome', 'objetivo', 'oferta', 'offerId', 'periodo', 'regras'])
    expect(body.agenda).not.toHaveProperty('inicio')
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith('/acme/campanhas/c1'))
  })


  it('com alteração pendente, ninguém edita: aviso e o atalho para a revisão', () => {
    renderWizard(running({ modoEdicao: 'leitura', motivoBloqueioEdicao: 'Esta campanha tem uma alteração aguardando aprovação.', alteracaoPendente: { enviadaPor: { id: 'u2', nome: 'Bruno' }, enviadaEm: '2026-11-10T13:00:00.000Z' } }), true)
    expect(screen.getByText(/Esta campanha tem uma alteração aguardando aprovação\. Enviada por Bruno/)).toBeTruthy()
    expect(screen.getByRole('link', { name: /Revisar alteração/ }).getAttribute('href')).toBe('/acme/campanhas/c1?alteracao=revisar')
    expect(screen.queryByRole('link', { name: /^Editar$/ })).toBeNull()
    expect(screen.getByTestId('pending-change-badge')).toBeTruthy()
    expect((screen.getByLabelText(/^Nome da campanha/) as HTMLInputElement).disabled).toBe(true)
  })
})

/**
 * Como no app (proteção registrada no `NavigationGuardProvider` da moldura), com `history.back()` falso que entrega o
 * `popstate` na hora: o log mostra se a sentinela saiu antes do `router.replace` (ZC-59).
 */
function renderGuarded(campaign: CampaignDetailDto, editing = false) {
  const log: string[] = []
  mocks.replace.mockImplementation((href: string) => log.push(`replace ${href}`))
  vi.spyOn(window.history, 'back').mockImplementation(() => {
    log.push('back')
    window.dispatchEvent(new PopStateEvent('popstate'))
  })
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <NavigationGuardProvider>
        <CampaignWizard campaign={campaign} editing={editing} />
      </NavigationGuardProvider>
    </QueryClientProvider>,
  )
  return log
}
const sentinelBefore = (log: string[], replace: string) => {
  expect(log.filter((entry) => entry === 'back')).toHaveLength(1)
  expect(log.indexOf('back')).toBeLessThan(log.indexOf(replace))
}

describe('voltar depois de salvar (ZC-59): a sentinela sai antes do router.replace', { timeout: 15_000 }, () => {
  afterEach(() => vi.restoreAllMocks())

  it('enviar a alteração para aprovação', async () => {
    const log = renderGuarded(running(), true)
    fireEvent.change(screen.getByLabelText(/^Nome da campanha/), { target: { value: 'Safra estendida' } })
    await goToConfirm()
    await waitFor(() => expect((screen.getByRole('button', { name: /Enviar alteração para aprovação/ }) as HTMLButtonElement).disabled).toBe(false))
    fireEvent.click(screen.getByRole('button', { name: /Enviar alteração para aprovação/ }))
    await waitFor(() => expect(log).toContain('replace /acme/campanhas/c1'))
    sentinelBefore(log, 'replace /acme/campanhas/c1')
  })

  it('salvar a campanha em Aguardando aprovação volta para a revisão', async () => {
    // Campanha completa (sem pendência que trave o Salvar): o número e o template dela existem.
    const NUMBER = { id: 'abababababababababababab', wabaId: 'w1', titulo: 'Acme Vendas', verifiedName: 'Acme', displayPhoneNumber: '+55 41 4000-0000', ativo: true, situacao: 'conectada' }
    const TEMPLATE = {
      templateId: 'tpl-1', wabaId: 'w1', isGlobalWaba: false, name: 'oferta_safra', language: 'pt_BR', category: 'MARKETING', status: 'APPROVED', rejectedReason: null, qualityScore: 'GREEN',
      header: null, body: { text: 'Olá!' }, footer: null, buttons: [], updatedAt: '2026-09-01T00:00:00Z', ownedByCompany: false, canEdit: false, canDelete: false, lockReason: 'external',
    }
    mocks.get.mockImplementation((url: string) => {
      if (url.endsWith('/whatsapp-numbers')) return ok({ numbers: [NUMBER] })
      if (url.endsWith('/campaigns/whatsapp-templates')) return ok({ registrationId: 'reg-1', isGlobalWaba: false, numero: 'Acme Vendas', templates: [TEMPLATE], lastSyncedAt: null, syncError: null })
      return routeGet(url)
    })
    const base = running()
    const awaiting = running({ status: 'aguardando_aprovacao', statusGravado: 'aguardando_aprovacao', modoEdicao: 'completo', podeEditar: true, submetidaPor: 'u1', input: { ...base.input, whatsappNumberId: NUMBER.id, periodo: { inicio: day(2), fim: day(30) }, agenda: { ...base.input.agenda, inicio: new Date(`${day(3)}T12:00:00Z`) } } })
    mocks.patch.mockImplementation(() => ok({ ...awaiting, nome: 'Safra revisada', input: { ...awaiting.input, nome: 'Safra revisada' } }))
    // Edição completa: o público estimado é pedido ao servidor (prévia).
    mocks.post.mockImplementation(() => ok({ clientes: 3, contatos: 5, exclusoes: { foraFiliais: 0, foraFiltros: 0, semWhatsapp: 0, optOut: 0 } }))
    const log = renderGuarded(awaiting, true)
    fireEvent.change(screen.getByLabelText(/^Nome da campanha/), { target: { value: 'Safra revisada' } })
    await waitFor(() => {
      const save = screen.getByRole('button', { name: /Salvar alterações/ }) as HTMLButtonElement
      expect([save.disabled, save.getAttribute('title')]).toEqual([false, null])
    })
    fireEvent.click(screen.getByRole('button', { name: /Salvar alterações/ }))
    await waitFor(() => expect(log).toContain('replace /acme/campanhas/c1'))
    sentinelBefore(log, 'replace /acme/campanhas/c1')
  })
})

describe('edição em Aguardando aprovação (#293)', { timeout: 15_000 }, () => {
  it('quem submeteu edita tudo: salva sem sair da aprovação e pode retirar; não há Submeter', async () => {
    renderWizard(running({ status: 'aguardando_aprovacao', statusGravado: 'aguardando_aprovacao', modoEdicao: 'completo', podeEditar: true, submetidaPor: 'u1' }), true)
    expect(screen.getByText(/A campanha continua aguardando aprovação/)).toBeTruthy()
    expect(screen.getByRole('button', { name: /Salvar alterações/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Retirar da aprovação/ })).toBeTruthy()
    await goToConfirm()
    expect(screen.queryByRole('button', { name: /Submeter para aprovação/ })).toBeNull()
  })
})
