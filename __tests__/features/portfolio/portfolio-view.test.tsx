/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'
import { RoutedTab, tabRouter } from '../../helpers/tab-route'
import type { ClientBolsaoItemDto, PortfolioItemDto } from '@/features/clients/types'

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  refetch: vi.fn(),
  createLead: vi.fn(),
  take: vi.fn(),
  perms: new Set<string>(),
  restricted: [] as string[],
  portfolio: { items: [] as unknown[], error: false, podeVerEquipe: false },
  portfolioCalls: [] as Array<Record<string, unknown>>,
  bolsao: { items: [] as unknown[], total: 0 },
}))

vi.mock('@/features/visits/components/useVisitLauncher', () => ({ useVisitLauncher: () => ({ launch: undefined, isHere: () => false, dialogs: null }) }))
vi.mock('@/features/garimpeiro/hooks/useGarimpeiro', () => ({ useGarimpeiroStatus: () => ({ data: undefined }), useGarimpeiroRealtime: () => undefined }))
vi.mock('@/features/garimpeiro/hooks/useClientGarimpeiro', () => ({ useClientGarimpeiro: () => ({ data: undefined }), useClassHistory: () => ({ data: [] }), useClassExplanation: () => ({ data: null }) }))
vi.mock('framer-motion', () => framerMotionMock())
vi.mock('next/navigation', async () => (await import('../../helpers/tab-route')).nextNavigationMock())
vi.mock('@/features/companies/hooks/useCompanySlug', () => ({ useCompanySlug: () => 'acme' }))
vi.mock('@/features/users/hooks/usePermissions', () => ({
  usePermissions: () => ({ isLoading: false, can: (key: string) => mocks.perms.has(key), canAny: (keys: readonly string[]) => keys.some((key) => mocks.perms.has(key)), escoposRestritos: mocks.restricted }),
}))
vi.mock('@/features/companies/hooks/useCompanyDirectory', () => ({ useCompanyMembers: () => ({ data: [{ id: 'u2', nome: 'Ana' }] }), useCompanyBranches: () => ({ data: [] }) }))
vi.mock('@/features/portfolios/hooks/usePortfolios', () => ({ usePending: () => ({ data: undefined }), usePortfolioSellers: () => ({ data: [] }) }))
vi.mock('@/features/portfolios/hooks/usePortfolioMutations', () => ({ useTransferClients: () => ({ mutate: vi.fn(), isPending: false, progress: null }) }))
vi.mock('@/features/portfolios/components/requests/MyRequestsSheet', () => ({ MyRequestsSheet: ({ open }: { open: boolean }) => (open ? <div>painel de pedidos</div> : null) }))
vi.mock('@/features/portfolios/components/requests/RequestClientDialog', () => ({ RequestClientDialog: ({ client }: { client: { nome: string } | null }) => (client ? <div>pedido de {client.nome}</div> : null) }))
vi.mock('@/features/portfolio/hooks/usePortfolio', () => ({
  usePortfolioRealtime: vi.fn(),
  usePortfolio: (filters: Record<string, unknown>) => {
    mocks.portfolioCalls.push(filters)
    const { items, error, podeVerEquipe } = mocks.portfolio
    return {
      data: error ? undefined : { pages: [{ items, total: items.length, nextOffset: null, visao: filters.visao, podeVerEquipe, faixaEmRisco: true }] },
      isLoading: false, isError: error, hasNextPage: false, isFetchingNextPage: false, fetchNextPage: vi.fn(), refetch: mocks.refetch,
    }
  },
}))
vi.mock('@/features/clients/hooks/useClientBolsao', () => ({
  DEFAULT_CLIENT_BOLSAO_FILTERS: { busca: '', cidade: [], motivo: [], filial: [], esperando: false },
  useClientBolsao: () => ({
    data: { pages: [{ items: mocks.bolsao.items, total: mocks.bolsao.total, nextOffset: null, cidades: ['Cascavel'] }] },
    isLoading: false, isError: false, hasNextPage: false, isFetchingNextPage: false, fetchNextPage: vi.fn(), refetch: vi.fn(),
  }),
}))
vi.mock('@/features/portfolio/hooks/useCreateClientLead', () => ({ useCreateClientLead: () => ({ mutate: mocks.createLead }) }))
vi.mock('@/features/portfolio/hooks/useTakeBolsaoClient', () => ({ useTakeBolsaoClient: () => ({ mutate: mocks.take, isPending: false }) }))
vi.mock('@/components/ui/dropdown-menu', () => {
  const Box = ({ children }: { children?: React.ReactNode }) => <div>{children}</div>
  return {
    DropdownMenu: Box,
    DropdownMenuTrigger: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
    DropdownMenuContent: Box,
    DropdownMenuSub: Box,
    DropdownMenuSubTrigger: ({ children }: { children?: React.ReactNode }) => <span>{children}</span>,
    DropdownMenuSubContent: Box,
    DropdownMenuItem: ({ children, onSelect }: { children?: React.ReactNode; onSelect?: () => void }) => <button type="button" onClick={onSelect}>{children}</button>,
  }
})

vi.mock('@/features/tasks/components/TaskFormDialog', () => ({
  TaskFormDialog: ({ prefill }: { prefill: { client?: { nome: string } } | null }) => (prefill ? <div data-testid="task-dialog">Nova tarefa para {prefill.client?.nome}</div> : null),
}))
vi.mock('@/features/agenda/components/AppointmentFormDialog', () => ({
  AppointmentFormDialog: ({ state }: { state: { prefill: { client?: { nome: string } } } | null }) => (state ? <div data-testid="appointment-dialog">Agendar com {state.prefill.client?.nome}</div> : null),
}))

import { PortfolioView } from '@/features/portfolio/components/PortfolioView'

const status = (value: string) => ({ status: value, ativoMeses: 6, inativoMeses: 12, filial: null })
const item = (overrides: Partial<PortfolioItemDto> = {}): PortfolioItemDto => ({
  id: 'c1', razaoSocial: 'Fazenda Boa Vista', nomeFantasia: null, cidade: 'Cascavel', uf: 'PR', filialNome: 'Filial Cascavel',
  vendedorId: 'u1', vendedorNome: null, situacaoCompra: status('em_risco') as PortfolioItemDto['situacaoCompra'], ultimaCompraEm: '2026-08-02T00:00:00.000Z', lead: null, proximoPasso: null,
  importancia: { nivel: 'alta', faturamento12m: 152340.5 },
  ...overrides,
})
const bolsaoItem = (overrides: Partial<ClientBolsaoItemDto> = {}): ClientBolsaoItemDto => ({
  id: 'b1', razaoSocial: 'Sítio Sem Dono', nomeFantasia: null, cidade: 'Toledo', uf: 'PR', filialId: 'f1', filialNome: 'Filial Toledo',
  situacaoCompra: status('inativo') as ClientBolsaoItemDto['situacaoCompra'], ultimaCompraEm: null, motivo: 'devolvido', motivoTexto: 'Devolvido por Ana',
  desde: new Date(Date.now() - 3 * 86_400_000).toISOString(), conversaEsperando: null,
  ...overrides,
})

const SELLER = ['clients.portfolio', 'clients.view', 'funnel.view', 'funnel.create']

beforeEach(() => {
  vi.clearAllMocks()
  mocks.perms = new Set(SELLER)
  mocks.restricted = ['filial', 'carteira']
  mocks.portfolio = { items: [item()], error: false, podeVerEquipe: false }
  mocks.portfolioCalls = []
  mocks.bolsao = { items: [], total: 0 }
  tabRouter.reset('/acme/carteira')
})

const renderView = () => render(<RoutedTab base="/acme/carteira">{(aba) => <PortfolioView aba={aba} />}</RoutedTab>)
afterEach(() => cleanup())

describe('Minha carteira', () => {
  it('mostra o título, o subtítulo e cada cliente com cidade/UF e filial, situação e última compra', () => {
    renderView()
    expect(screen.getByRole('heading', { name: 'Minha carteira' })).toBeTruthy()
    expect(screen.getByText('Seus clientes, com os em risco primeiro e depois os de maior importância.')).toBeTruthy()
    const row = screen.getByTestId('portfolio-row')
    expect(within(row).getByText('Fazenda Boa Vista')).toBeTruthy()
    expect(within(row).getByText('Cascavel/PR · Filial Cascavel')).toBeTruthy()
    expect(within(row).getAllByText('Em risco').length).toBeGreaterThan(0)
    expect(within(row).getByText(/^02\/08\/2026 · há \d+ dias$/)).toBeTruthy()
    // Importância (issue #87): selo e o faturamento de 12 meses abaixo da última compra.
    expect(within(row).getByText('Importância alta')).toBeTruthy()
    expect(within(row).getByText(/^R\$\s152\.340,50 em 12 meses$/)).toBeTruthy()
    // Na visão "Minha", não há coluna de vendedor.
    expect(screen.queryByText('Vendedor')).toBeNull()
  })

  it('clicar no cliente abre a ficha', () => {
    renderView()
    fireEvent.click(screen.getByRole('button', { name: /^Fazenda Boa Vista/ }))
    expect(tabRouter.push).toHaveBeenCalledWith('/acme/clientes/c1')
  })

  it('sem compra mostra "Sem registro"', () => {
    mocks.portfolio.items = [item({ ultimaCompraEm: null, situacaoCompra: status('sem_compra') as PortfolioItemDto['situacaoCompra'] })]
    renderView()
    expect(screen.getByText('Sem registro')).toBeTruthy()
  })

  it('carteira vazia mostra os textos e "Ver o Bolsão", que abre a aba Bolsão (critério 5)', () => {
    mocks.perms = new Set([...SELLER, 'conversations.bolsao'])
    mocks.portfolio.items = []
    mocks.bolsao = { items: [bolsaoItem()], total: 12 }
    renderView()
    expect(screen.getByText('Carteira vazia')).toBeTruthy()
    expect(screen.getByText('Os clientes em que você é o vendedor aparecem aqui.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Ver o Bolsão' }))
    expect(tabRouter.path).toBe('/acme/carteira/bolsao')
    expect(screen.getByText('Sítio Sem Dono')).toBeTruthy()
  })

  it('sem "Ver o Bolsão": nem a aba Bolsão nem o botão na carteira vazia', () => {
    mocks.portfolio.items = []
    window.history.replaceState(null, '', '/acme/carteira?aba=bolsao')
    renderView()
    expect(screen.queryByRole('tab', { name: /Bolsão/ })).toBeNull()
    expect(screen.getByText('Carteira vazia')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Ver o Bolsão' })).toBeNull()
    expect(tabRouter.path).toBe('/acme/carteira/carteira')
  })

  it('cada aba no caminho (ZC-27): a base vai para /carteira e o endereço antigo ?aba=bolsao para /bolsao, mantendo os filtros', () => {
    mocks.perms = new Set([...SELLER, 'conversations.bolsao'])
    tabRouter.reset('/acme/carteira?aba=bolsao&cidade=Toledo')
    renderView()
    expect(tabRouter.replace).toHaveBeenCalledWith('/acme/carteira/bolsao?cidade=Toledo', { scroll: false })
    expect(screen.getByRole('tab', { name: /Bolsão/ }).getAttribute('aria-selected')).toBe('true')
    fireEvent.click(screen.getByRole('tab', { name: /Minha carteira/ }))
    expect(tabRouter.push).toHaveBeenCalledWith('/acme/carteira/carteira', { scroll: false })
  })

  it('nenhum resultado com filtros: "Limpar filtros" tira os filtros da URL', () => {
    mocks.portfolio.items = []
    window.history.replaceState(null, '', '/acme/carteira?busca=xyz&compras=inativo')
    renderView()
    expect(screen.getByText('Nenhum cliente com esses filtros')).toBeTruthy()
    fireEvent.click(screen.getAllByRole('button', { name: 'Limpar filtros' }).at(-1)!)
    expect(window.location.search).toBe('')
  })

  it('erro ao carregar: "Tentar novamente" refaz a consulta', () => {
    mocks.portfolio.error = true
    renderView()
    fireEvent.click(screen.getByRole('button', { name: /Tentar novamente/ }))
    expect(mocks.refetch).toHaveBeenCalled()
  })
})

describe('visão da equipe', () => {
  it('vendedor (carteira restrita) não vê o filtro Carteira', () => {
    renderView()
    expect(screen.queryByRole('radiogroup', { name: 'Carteira' })).toBeNull()
  })

  it('gerente escolhe "Da equipe": aparecem o vendedor de cada cliente e o filtro Vendedor (critério 3)', () => {
    mocks.restricted = ['filial']
    mocks.portfolio = { items: [item({ vendedorId: 'u2', vendedorNome: 'Ana' })], error: false, podeVerEquipe: true }
    renderView()
    fireEvent.click(screen.getByRole('radio', { name: 'Da equipe' }))
    expect(window.location.search).toBe('?visao=equipe')
    expect(mocks.portfolioCalls.at(-1)).toMatchObject({ visao: 'equipe' })
    expect(screen.getAllByText('Vendedor').length).toBeGreaterThan(0)
    expect(within(screen.getByTestId('portfolio-row')).getByText('Ana')).toBeTruthy()
  })
})

describe('ações por cliente', () => {
  it('com lead em andamento, "Abrir lead" no lugar de "Criar lead" (critério 4)', () => {
    mocks.portfolio.items = [item({ lead: { id: 'l1', etapa: 'lead' } })]
    renderView()
    expect(screen.queryByText('Criar lead')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Abrir lead/ }))
    expect(tabRouter.push).toHaveBeenCalledWith('/acme/funil/c1')
  })

  it('"Criar lead" escolhe a etapa e cria o lead do cliente', () => {
    renderView()
    expect(screen.queryByText('Abrir lead')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Venda quente' }))
    expect(mocks.createLead).toHaveBeenCalledWith({ client: expect.objectContaining({ id: 'c1' }), etapa: 'venda_quente' })
  })

  it('sem permissão de criar lead no Funil, "Criar lead" não aparece', () => {
    mocks.perms = new Set(['clients.portfolio', 'clients.view', 'funnel.view'])
    renderView()
    expect(screen.queryByText('Criar lead')).toBeNull()
    expect(screen.getByRole('button', { name: /Abrir a ficha/ })).toBeTruthy()
  })
})

describe('aba Bolsão', () => {
  beforeEach(() => {
    mocks.perms = new Set([...SELLER, 'conversations.bolsao', 'conversations.take'])
    window.history.replaceState(null, '', '/acme/carteira?aba=bolsao')
  })

  it('mostra o total na aba, o motivo, há quanto tempo e a conversa esperando, com "Assumir"', () => {
    mocks.bolsao = {
      items: [bolsaoItem(), bolsaoItem({ id: 'b2', razaoSocial: 'Com conversa', conversaEsperando: { id: 'v1', desde: new Date(Date.now() - 2 * 3_600_000).toISOString() } })],
      total: 2,
    }
    renderView()
    expect(screen.getByRole('tab', { name: /Bolsão/ }).textContent).toContain('2')
    const [first, second] = screen.getAllByTestId('bolsao-row')
    expect(within(first!).getByText('Devolvido por Ana')).toBeTruthy()
    expect(within(first!).getByText('Há 3 dias')).toBeTruthy()
    expect(within(first!).queryByRole('button', { name: /Assumir/ })).toBeNull()
    expect(within(second!).getByText('Conversa esperando há 2 horas')).toBeTruthy()
    fireEvent.click(within(second!).getByRole('button', { name: /Assumir/ }))
    expect(mocks.take).toHaveBeenCalledWith({ clientId: 'b2', conversationId: 'v1' })
  })

  it('sem permissão de assumir conversa, "Assumir" não aparece', () => {
    mocks.perms.delete('conversations.take')
    mocks.bolsao = { items: [bolsaoItem({ conversaEsperando: { id: 'v1', desde: new Date().toISOString() } })], total: 1 }
    renderView()
    expect(screen.queryByRole('button', { name: /Assumir/ })).toBeNull()
  })

  it('Bolsão vazio', () => {
    renderView()
    expect(screen.getByText('Nenhum cliente no Bolsão')).toBeTruthy()
    expect(screen.getByText('Os clientes sem dono das suas filiais aparecem aqui.')).toBeTruthy()
  })
})

describe('Minha carteira — Tarefas e Agenda (issue #89)', () => {
  it('com "Tarefas e Agenda": coluna Próximo passo com o compromisso, "Tarefa atrasada" em destaque e "Nada agendado"', () => {
    mocks.perms = new Set([...SELLER, 'agenda.own'])
    mocks.portfolio.items = [
      item({ proximoPasso: { compromisso: { tipoNome: 'Reunião', cor: 'azul', data: '2026-10-23', inicio: '14:00' }, tarefasAbertas: 2, tarefaAtrasada: true } }),
      item({ id: 'c2', razaoSocial: 'Sítio Novo', proximoPasso: { compromisso: null, tarefasAbertas: 2, tarefaAtrasada: false } }),
      item({ id: 'c3', razaoSocial: 'Granja Vazia', proximoPasso: { compromisso: null, tarefasAbertas: 0, tarefaAtrasada: false } }),
    ]
    renderView()
    expect(screen.getByText('Próximo passo')).toBeTruthy()
    expect(screen.getByText('Reunião · 23/10, 14h')).toBeTruthy()
    expect(screen.getByText('Tarefa atrasada').closest('span')!.parentElement!.className).toContain('text-destructive')
    expect(screen.getByText('2 tarefas abertas')).toBeTruthy()
    expect(screen.getByText('Nada agendado')).toBeTruthy()
    expect(screen.getByText('Alerta')).toBeTruthy()
  })

  it('"Nova tarefa" e "Agendar compromisso" do menu abrem com o cliente preenchido', () => {
    mocks.perms = new Set([...SELLER, 'agenda.own'])
    renderView()
    // O menu falso não para o clique: a linha também abriria a ficha. Aqui só interessa o diálogo, então não navega.
    tabRouter.push.mockImplementationOnce(() => undefined).mockImplementationOnce(() => undefined)
    fireEvent.click(screen.getByRole('button', { name: /Nova tarefa/ }))
    expect(screen.getByTestId('task-dialog').textContent).toBe('Nova tarefa para Fazenda Boa Vista')
    fireEvent.click(screen.getByRole('button', { name: /Agendar compromisso/ }))
    expect(screen.getByTestId('appointment-dialog').textContent).toBe('Agendar com Fazenda Boa Vista')
  })

  it('sem "Tarefas e Agenda": nem a coluna, nem o filtro Alerta, nem as ações', () => {
    renderView()
    expect(screen.queryByText('Próximo passo')).toBeNull()
    expect(screen.queryByText('Alerta')).toBeNull()
    expect(screen.queryByRole('button', { name: /Nova tarefa/ })).toBeNull()
  })
})

