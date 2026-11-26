/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'
import { tabRouter } from '../../helpers/tab-route'
import type { ClientProfileDto } from '@/features/clients/types'

const mocks = vi.hoisted(() => ({
  client: { data: undefined as unknown, isLoading: false, isError: false, error: null as unknown, refetch: vi.fn() },
  history: { data: [] as unknown[], isLoading: false, isError: false, refetch: vi.fn() },
  historyEnabled: vi.fn(),
  can: vi.fn((_key: string) => true),
  push: vi.fn(),
  tabProps: vi.fn(),
}))

vi.mock('@/features/visits/components/client/ClientCheckInButton', () => ({ ClientCheckInButton: () => null }))
vi.mock('@/features/classificador/hooks/useClassificador', () => ({ useClassificadorStatus: () => ({ data: undefined }), useClassificadorRealtime: () => undefined }))
vi.mock('@/features/classificador/hooks/useClientClassificador', () => ({ useClientClassificador: () => ({ data: undefined }), useClassHistory: () => ({ data: [] }), useClassExplanation: () => ({ data: null }) }))
vi.mock('framer-motion', () => framerMotionMock())
vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }))
vi.mock('next/navigation', async () => (await import('../../helpers/tab-route')).nextNavigationMock())
vi.mock('@/features/companies/hooks/useCompanySlug', () => ({ useCompanySlug: () => 'acme' }))
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ isLoading: false, can: mocks.can, canAny: (keys: readonly string[]) => keys.some((key) => mocks.can(key)) }) }))
vi.mock('@/features/users/hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ data: { _id: 'me' } }) }))
vi.mock('@/features/portfolios/components/requests/RequestClientDialog', () => ({ RequestClientDialog: ({ client }: { client: { nome: string } | null }) => (client ? <div>pedido de {client.nome}</div> : null) }))
vi.mock('@/features/clients/hooks/useClients', () => ({ useClient: () => mocks.client }))
vi.mock('@/features/proposals/hooks/useClientProposals', () => ({
  useClientProposals: (_id: string, enabled: boolean) => {
    mocks.historyEnabled(enabled)
    return mocks.history
  },
  useClientProposalsRealtime: vi.fn(),
}))
// Blocos com testes próprios: aqui só importa qual aba aparece.
vi.mock('@/features/clients/components/page/ClientOverviewTab', () => ({ ClientOverviewTab: () => <div>conteúdo da visão geral</div> }))
vi.mock('@/features/proposals/components/client-history/ClientProposalsTab', () => ({
  ClientProposalsTab: (props: unknown) => {
    mocks.tabProps(props)
    return <div>conteúdo do histórico</div>
  },
}))
vi.mock('@/features/clients/components/ClientEditDialog', () => ({ ClientEditDialog: ({ open }: { open: boolean }) => (open ? <div>edição do cliente</div> : null) }))
vi.mock('@/features/custom-fields/components/client/ClientHighlights', () => ({ ClientHighlights: () => null }))
vi.mock('@/features/proposals/components/client-history/ShowCancelledToggle', () => ({ ShowCancelledToggle: () => <div data-testid="show-cancelled-toggle" /> }))

import { ClientPage } from '@/features/clients/components/page/ClientPage'
import { rememberListSearch } from '@/features/layout/utils/list-return'

const client = {
  id: 'c1', razaoSocial: 'Fazenda Boa Ltda', nomeFantasia: 'Fazenda Boa', documento: '12345678000190', tipoPessoa: 'pj',
  cidade: 'Maringá', uf: 'PR', filialId: 'f1', filialNome: 'Maringá Centro', vendedorId: null, vendedorNome: null,
  email: 'contato@boa.com', endereco: null, optOut: { em: '2026-10-01', motivo: 'descadastro' }, campos: {}, tags: [],
  situacaoCompra: { status: 'sem_compra' }, externo: null, ultimaCompraEm: null, contatos: [], memorias: [],
  importancia: { nivel: 'sem_compra', faturamento12m: 0 },
  lead: { id: 'l1' }, conversa: null, filialAlteracao: null, contatoPrincipal: null,
} as unknown as ClientProfileDto

const quote = (over: Record<string, unknown>) => ({ tipo: 'cotacao', id: 'q', situacao: 'aprovada', total: 10, ...over })
const proposal = (over: Record<string, unknown>) => ({ tipo: 'proposta', id: 'p', atual: true, substituida: false, cancelada: false, total: 10, categoria: { nome: 'Propostas' }, resposta: { situacao: 'sem_resposta' }, ...over })

/** Contador da aba "Cotações e propostas" (o `Badge` do DS dentro da aba). */
const historyCount = () => screen.getByRole('tab', { name: /Cotações e propostas/ }).textContent?.replace('Cotações e propostas', '')

beforeEach(() => {
  vi.clearAllMocks()
  window.sessionStorage.clear()
  tabRouter.reset('/acme/clientes/c1')
  mocks.can.mockImplementation(() => true)
  mocks.client = { data: client, isLoading: false, isError: false, error: null, refetch: vi.fn() }
  mocks.history = { data: [proposal({ id: 'a' }), proposal({ id: 'b', atual: false, substituida: true }), proposal({ id: 'c' })], isLoading: false, isError: false, refetch: vi.fn() }
})
afterEach(() => cleanup())

describe('página do cliente', () => {
  it('cabeçalho: razão social, documento · fantasia, selo Opt-out e as duas ações', () => {
    render(<ClientPage clientId="c1" />)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Fazenda Boa Ltda')
    expect(screen.getByText('12.345.678/0001-90 · Fazenda Boa')).toBeTruthy()
    expect(screen.getByText('Opt-out')).toBeTruthy()
    expect(screen.getByRole('link', { name: /Ver no funil/ }).getAttribute('href')).toBe('/acme/funil/c1')
    fireEvent.click(screen.getByRole('button', { name: /Editar dados/ }))
    expect(screen.getByText('edição do cliente')).toBeTruthy()
    expect(screen.getByText('Bolsão')).toBeTruthy()
    expect(screen.getByText('Maringá Centro')).toBeTruthy()
  })

  it('aba do navegador com o nome do cliente', () => {
    document.title = 'Cliente · Zaturno'
    render(<ClientPage clientId="c1" />)
    expect(document.title).toBe('Fazenda Boa Ltda · Zaturno')
  })

  it('enquanto o cliente carrega, a aba mantém o título genérico da rota', () => {
    document.title = 'Cliente · Zaturno'
    mocks.client = { data: undefined, isLoading: true, isError: false, error: null, refetch: vi.fn() }
    render(<ClientPage clientId="c1" />)
    expect(document.title).toBe('Cliente · Zaturno')
  })

  it('sem funil, sem lead ou sem edição: as ações somem', () => {
    mocks.can.mockImplementation((key: string) => key !== 'funnel.view' && key !== 'clients.edit')
    render(<ClientPage clientId="c1" />)
    expect(screen.queryByRole('link', { name: /Ver no funil/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Editar dados/ })).toBeNull()
  })

  it('caminho "Clientes" volta para a lista com a mesma busca (critério 1)', () => {
    rememberListSearch('/acme/clientes', '?busca=boa')
    render(<ClientPage clientId="c1" />)
    expect(screen.getByRole('link', { name: 'Clientes' }).getAttribute('href')).toBe('/acme/clientes?busca=boa')
  })

  it('link aberto direto: o caminho volta para a lista sem filtros', () => {
    render(<ClientPage clientId="c1" />)
    expect(screen.getByRole('link', { name: 'Clientes' }).getAttribute('href')).toBe('/acme/clientes')
  })

  it('cliente fora da carteira ou inexistente: "Cliente não encontrado", sem dados (critério 2)', () => {
    mocks.client = { data: undefined, isLoading: false, isError: true, error: { response: { status: 404 } }, refetch: vi.fn() }
    render(<ClientPage clientId="c1" />)
    expect(screen.getByText('Cliente não encontrado')).toBeTruthy()
    expect(screen.getByText('Ele não existe ou está fora da sua carteira.')).toBeTruthy()
    expect(screen.queryByText('Fazenda Boa Ltda')).toBeNull()
    expect(screen.queryByRole('tab')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Voltar aos clientes' }))
    expect(tabRouter.routerPush).toHaveBeenCalledWith('/acme/clientes')
  })

  it('aba pelo link e contagem só das vigentes (critério 3)', () => {
    tabRouter.reset('/acme/clientes/c1/historico')
    render(<ClientPage clientId="c1" />)
    expect(screen.getByText('conteúdo do histórico')).toBeTruthy()
    expect(historyCount()).toBe('2')
    fireEvent.mouseDown(screen.getByRole('tab', { name: /Visão geral/ }))
    expect(screen.getByText('conteúdo da visão geral')).toBeTruthy()
    expect(tabRouter.replace).toHaveBeenCalledWith('/acme/clientes/c1/visao-geral')
    expect(window.location.search).toBe('')
  })

  it('cada aba no caminho (ZC-27): a base abre a Visão geral e o link antigo ?aba=historico vai para /historico com os filtros', () => {
    const view = render(<ClientPage clientId="c1" />)
    expect(tabRouter.replace).toHaveBeenCalledWith('/acme/clientes/c1/visao-geral')
    view.unmount()
    tabRouter.reset('/acme/clientes/c1?aba=historico&categoria=cotacoes')
    render(<ClientPage clientId="c1" />)
    expect(tabRouter.replace).toHaveBeenCalledWith('/acme/clientes/c1/historico?categoria=cotacoes')
    expect(screen.getByText('conteúdo do histórico')).toBeTruthy()
  })

  it('contagem (regressão #123): cotações não canceladas + propostas vigentes, nunca as canceladas', () => {
    window.history.replaceState(null, '', '/acme/clientes/c1?aba=historico')
    mocks.history.data = [quote({ id: 'q1' }), quote({ id: 'q2', situacao: 'cancelada' }), proposal({ id: 'p1', cancelada: true })]
    render(<ClientPage clientId="c1" />)
    expect(historyCount()).toBe('1')
  })

  it('só com quotes.view a aba aparece; filtros, página e permissões por tipo chegam à aba', () => {
    window.history.replaceState(null, '', '/acme/clientes/c1?aba=historico&categoria=cotacoes&status=aprovadas,reprovadas&envioDe=2026-10-01&pagina=2')
    mocks.can.mockImplementation((key: string) => key !== 'proposals.view')
    render(<ClientPage clientId="c1" />)
    expect(screen.getByRole('tab', { name: /Cotações e propostas/ })).toBeTruthy()
    expect(mocks.tabProps).toHaveBeenLastCalledWith(expect.objectContaining({
      filters: { categoria: 'cotacoes', status: ['aprovadas', 'reprovadas'], envioDe: '2026-10-01', envioAte: '', vencDe: '', vencAte: '' },
      page: 2,
      can: expect.objectContaining({ cotacoes: true, propostas: false }),
    }))
  })

  it('mudar um filtro volta à página 1; links antigos (?tipo, ?situacao, ?resultado) viram categoria/status e saem da URL', () => {
    window.history.replaceState(null, '', '/acme/clientes/c1?aba=historico&tipo=propostas&resultado=reprovadas&pagina=3')
    render(<ClientPage clientId="c1" />)
    expect(mocks.tabProps).toHaveBeenLastCalledWith(expect.objectContaining({ filters: expect.objectContaining({ categoria: 'propostas', status: ['reprovadas'] }), page: 3 }))
    const { onFiltersChange } = mocks.tabProps.mock.lastCall![0] as { onFiltersChange: (next: Record<string, unknown>) => void }
    act(() => onFiltersChange({ vencDe: '2026-10-01' }))
    const params = new URLSearchParams(window.location.search)
    expect(params.get('resultado')).toBeNull()
    expect(params.get('tipo')).toBeNull()
    expect(params.get('pagina')).toBeNull()
    expect(params.get('categoria')).toBe('propostas')
    expect(params.get('status')).toBe('reprovadas')
    expect(params.get('vencDe')).toBe('2026-10-01')
  })

  it('"Mostrar canceladas" fica na linha das abas, só com a aba Cotações e propostas', () => {
    render(<ClientPage clientId="c1" />)
    expect(screen.queryByTestId('show-cancelled-toggle')).toBeNull()
    fireEvent.mouseDown(screen.getByRole('tab', { name: /Cotações e propostas/ }))
    expect(screen.getByTestId('show-cancelled-toggle')).toBeTruthy()
    expect(historyCount()).toBe('2')
  })

  it('sem proposals.view nem quotes.view: a aba não aparece e o link do histórico abre na Visão geral (critério 6)', () => {
    window.history.replaceState(null, '', '/acme/clientes/c1?aba=historico')
    mocks.can.mockImplementation((key: string) => key !== 'proposals.view' && key !== 'quotes.view')
    render(<ClientPage clientId="c1" />)
    expect(screen.queryByRole('tab', { name: /Cotações e propostas/ })).toBeNull()
    expect(screen.getByText('conteúdo da visão geral')).toBeTruthy()
    expect(screen.queryByText('conteúdo do histórico')).toBeNull()
    expect(mocks.historyEnabled).toHaveBeenCalledWith(false)
  })
})
