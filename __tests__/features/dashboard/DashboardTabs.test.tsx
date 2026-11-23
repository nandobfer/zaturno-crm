/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { framerMotionMock } from '../../helpers/framer-motion'

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  permissions: new Set<string>(),
  companyContext: vi.fn(),
}))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))
vi.mock('next/navigation', async () => ({
  ...(await import('../../helpers/tab-route')).nextNavigationMock(),
  useParams: () => ({ slug: 'acme' }),
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND')
  },
}))
vi.mock('next/link', () => ({
  default: ({ href, children, ...props }: { href: string; children: React.ReactNode }) => <a href={href} {...props}>{children}</a>,
}))
vi.mock('@/lib/api', () => ({
  api: { get: mocks.get, patch: vi.fn(), post: vi.fn() },
  apiErrorMessage: (error: { message?: string }, fallback: string) => error?.message ?? fallback,
}))
vi.mock('@/features/users/hooks/usePermissions', () => ({
  usePermissions: () => ({ isLoading: false, can: (key: string) => mocks.permissions.has(key) }),
}))
vi.mock('@/lib/auth/server', () => ({ getCompanyContext: mocks.companyContext }))
vi.mock('@/lib/pusher/useCompanyRealtime', () => ({ useCompanyRealtime: vi.fn(), useCompanyChannels: () => [] }))

import { DashboardView } from '@/features/dashboard/components/DashboardView'
import { RoutedTab, tabRouter } from '../../helpers/tab-route'
import { DashboardScreen } from '@/features/dashboard/components/DashboardScreen'
import { DASHBOARD_TAB_STORAGE_KEY } from '@/features/dashboard/utils/tabs'
import type { CampaignReportDto, CampaignReportGoalDto, CampaignsDashboardDto, MyCampaignGoalsDto, MyDayDto, MyResultsDto, ResultsDto, SalesAgentDashboardDto } from '@/features/dashboard/types'

const ind = (valor: number, anterior: number | null = null) => ({ valor, anterior, tendencia: anterior === null ? 'sem_base' as const : 'alta' as const })

const myDay: MyDayDto = {
  filas: { sla_estourado: 2, sem_responsavel_aguardando: 0, janela_expirando: 1, aguardando_resposta: 3, janela_fechada_cotacao: 0, abandonada: 0, parada: 0 },
  criticas: ['sla_estourado'],
  proximasAcoes: [{ conversationId: 'conv1', nome: 'Agro Norte', motivo: 'janela_expirando', ultimaMensagemEm: null }],
  leadsQuentes: [{ leadId: 'l1', clientId: 'c1', razaoSocial: 'Fazenda Sol', interesse: 5 }],
  recemAtribuidos: [],
}
const myResults: MyResultsDto = {
  convertido: ind(1000, 800), taxaConversao: ind(25), carteiraEmCotacao: 500, potencialVendaQuente: 300, leadsSemProposta: 2, respostas: ind(10, 10), tempoMedioRespostaMin: null,
}
const results: ResultsDto = {
  convertido: ind(5000), cotacaoAceitaCampanha: ind(1200, 1000),
  funil: { prospeccao: 3, lead: 2, venda_quente: 1, convertido: 1, perdido: 0, opt_out: 0 },
  porFilial: [{ filialId: 'f1', nome: 'Matriz', regional: null, convertido: null }],
  porRegional: null,
  mensal: null,
  metasCampanhas: { total: 5, atingiram: 2, realizado: 300000, meta: 400000 },
}

const report: CampaignReportDto = {
  campanhas: [{ id: 'cmp1', codigo: 'CMP-014', nome: 'Mês do Caminhoneiro', status: 'em_disparo', inicio: '2026-10-01T12:00:00.000Z', fim: null }],
  campanha: { id: 'cmp1', codigo: 'CMP-014', nome: 'Mês do Caminhoneiro', status: 'em_disparo', inicio: '2026-10-01T12:00:00.000Z', fim: null },
  vigencia: { de: '2026-10-01', ate: '2026-10-06' },
  periodo: null,
  filtros: { regional: [], filial: ['f1'], vendedor: [] },
  opcoes: { regionais: [], filiais: [{ id: 'f1', nome: 'Londrina (PR)' }, { id: 'f2', nome: 'Cambé (PR)' }], vendedores: [], vendedorVisivel: false },
  indicadoresVolume: [{ id: 'ind1', nome: 'Itens vendidos', unidade: 'un' }],
  relatorio: {
    kpis: { clientes: 38, contatados: 34, naoContatados: 4, convertidos: 4, valor: 18900, volumes: { ind1: 12 } },
    conversao: { comContato: 3, semContato: 1 },
    etapas: [{ etapa: 'prospeccao', total: 9 }, { etapa: 'convertido', total: 4 }],
    responsaveis: [{ id: 'u1', nome: 'Milena Rocha', total: 31 }],
    motivos: [{ motivo: 'sem_whatsapp', total: 1, origem: 'Meta · erro 131026' }],
    entrega: { publico: 38, enviadas: 37, entregues: 34, lidas: 29, responderam: 15 },
    diario: [{ dia: '2026-10-01', contatados: 10, respostas: 4, acumulado: 10, noPeriodo: true }],
  },
  ranking: {
    podeAlternar: true,
    filiais: [{ vendedorId: 'u1', nome: 'Milena Rocha', vendas: 4, valor: 18900, volumes: { ind1: 12 }, oportunidades: 31, voce: true }],
    empresa: [
      { vendedorId: 'u2', nome: 'Dani Angelis', vendas: 9, valor: 41200, volumes: { ind1: 3 }, oportunidades: 40, voce: false },
      { vendedorId: 'u1', nome: 'Milena Rocha', vendas: 4, valor: 18900, volumes: { ind1: 12 }, oportunidades: 31, voce: true },
    ],
  },
  metas: null,
}

const baseGoal = { atingida: false, manual: false, realizadoEm: null, realizadoPorNome: null, detalhe: null }
const goals: CampaignReportGoalDto[] = [
  {
    ...baseGoal, goalTypeId: 'g1', nome: 'Meta financeira', tipoValor: 'moeda', metrica: 'financeira', valor: 150000, realizado: 60000, progresso: 0.4, ritmoEsperado: 50000, status: 'no_ritmo',
    detalhe: {
      filiais: [
        { id: 'f2', nome: 'Cambé (PR)', realizado: 18000, taxa: null, participacao: 30, filtrada: false },
        { id: 'f1', nome: 'Londrina (PR)', realizado: 42000, taxa: null, participacao: 70, filtrada: true },
      ],
      vendedores: [{ id: 'u2', nome: 'Dani Angelis', realizado: 60000, taxa: null, participacao: 100, filtrada: false }],
      filtro: { rotulo: 'Londrina (PR)', realizado: 42000, participacao: 70 },
    },
  },
  { ...baseGoal, goalTypeId: 'g2', nome: 'Visitas', tipoValor: 'numero', metrica: null, valor: 40, realizado: 12, progresso: 0.3, ritmoEsperado: null, status: null, manual: true, realizadoEm: '2026-10-04T15:00:00.000Z', realizadoPorNome: 'Milena Rocha' },
  { ...baseGoal, goalTypeId: 'g3', nome: 'Brindes', tipoValor: 'numero', metrica: null, valor: 5, realizado: null, progresso: null, ritmoEsperado: null, status: 'aguardando', manual: true },
]

const campaignsTab: CampaignsDashboardDto = {
  ativas: [],
  tabela: [
    { id: 'c1', codigo: 'CMP-1', nome: 'Sem meta', status: 'em_disparo', disparos: 10, taxaResposta: 10, leads: 1, optOuts: 0, convertido: 100, metaFinanceira: null },
    { id: 'c2', codigo: 'CMP-2', nome: 'Abaixo', status: 'em_disparo', disparos: 10, taxaResposta: 10, leads: 1, optOuts: 0, convertido: 200, metaFinanceira: { progresso: 0.2, status: 'abaixo_ritmo' } },
    { id: 'c3', codigo: 'CMP-3', nome: 'Batida', status: 'concluida', disparos: 10, taxaResposta: 10, leads: 1, optOuts: 0, convertido: 300, metaFinanceira: { progresso: 1.1, status: 'atingida' } },
  ],
}

const myGoals: MyCampaignGoalsDto = {
  campanhas: [{
    id: 'cmp1', codigo: 'CMP-014', nome: 'Mês do Caminhoneiro', periodo: { inicio: '2026-10-01', fim: '2026-10-30' },
    metas: [{ ...baseGoal, goalTypeId: 'g1', nome: 'Meta financeira', tipoValor: 'moeda', metrica: 'financeira', valor: 150000, realizado: 60000, progresso: 0.4, ritmoEsperado: 50000, status: 'no_ritmo' }],
    voce: { valor: 8000, convertidos: 2 },
  }],
}

let responses: Record<string, () => Promise<unknown>>

function ok<T>(data: T) {
  return () => Promise.resolve({ data: { success: true, data } })
}

function renderView(agentInUse = false) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <RoutedTab base="/acme/dashboard">{(aba) => <DashboardView agentInUse={agentInUse} aba={aba} />}</RoutedTab>
    </QueryClientProvider>,
  )
}

const agentDto = (patch: Partial<SalesAgentDashboardDto> = {}): SalesAgentDashboardDto => ({
  comparacao: true,
  totais: { atendimentos: ind(10, 8), passagens: ind(6, 6), taxaCotacao: ind(40, 50), taxaConversao: ind(20, 10), duracaoMediaMin: ind(12, 10), valorConvertido: ind(4800, 2400) },
  funil: { etapas: [
    { id: 'atendimentos', label: 'Atendimentos', valor: 10, pctAnterior: null },
    { id: 'cotacao', label: 'Com cotação do agente', valor: 4, pctAnterior: 40 },
    { id: 'convertidos', label: 'Convertidos', valor: 2, pctAnterior: 50 },
  ] },
  evolucao: { granularidade: 'dia', pontos: [{ inicio: '2026-10-01', atendimentos: 10, passagens: 6, conversoes: 2 }] },
  motivos: [{ motivo: 'pedido_cotacao', label: 'Pedido de cotação', total: 4, pct: 66.7 }, { motivo: 'produto_nao_encontrado', label: 'Produto não encontrado', total: 2, pct: 33.3 }],
  destinos: [{ destino: 'vendedor', total: 5, pct: 83.3 }, { destino: 'bolsao', total: 1, pct: 16.7 }],
  segmentos: [{ segmento: 'prospect', atendimentos: 0, taxaCotacao: null, taxaConversao: null }, { segmento: 'inativo', atendimentos: 0, taxaCotacao: null, taxaConversao: null }, { segmento: 'em_risco', atendimentos: 0, taxaCotacao: null, taxaConversao: null }, { segmento: 'recorrente', atendimentos: 10, taxaCotacao: 40, taxaConversao: 20 }],
  jogadas: [{ jogada: 'recompra', label: 'Recompra', oferecidas: 4, aceitas: 1, taxaAceite: 25 }],
  grupos: null,
  filiais: [{ filialId: 'f1', nome: 'Londrina', atendimentos: 10, passagens: 6, taxaCotacao: 40, taxaConversao: 20, valorConvertido: 4800 }],
  ...patch,
})
const agentSessions = () => Promise.resolve({ data: { success: true, data: [{ id: 's1', conversationId: 'conv9', contato: 'João Frota', iniciadoEm: '2026-10-02T13:00:00.000Z', segmento: 'recorrente', grupo: 'jogadas', status: 'passado', motivoTexto: 'Pedido de cotação', encerramento: 'passagem', destino: { tipo: 'vendedor', nome: 'Milena' }, cotacao: null }], pagination: { page: 1, limit: 50, total: 1, totalPages: 1 } } })

const tabNames = () => screen.getAllByRole('tab').map((tab) => tab.textContent)
const selectedTab = () => screen.getAllByRole('tab').find((tab) => tab.getAttribute('aria-selected') === 'true')?.textContent

beforeEach(() => {
  vi.clearAllMocks()
  window.localStorage.clear()
  tabRouter.reset('/acme/dashboard')
  mocks.permissions = new Set(['dashboard.view'])
  responses = {
    '/acme/branches': ok([]),
    '/acme/dashboard/my-day': ok(myDay),
    '/acme/dashboard/my-results': ok(myResults),
    '/acme/dashboard/my-campaign-goals': ok({ campanhas: [] }),
    '/acme/dashboard/results': ok(results),
    '/acme/dashboard/team': ok({ cards: {}, vendedores: [], leadsSemResponsavel: [] }),
    '/acme/dashboard/campaigns': ok({ ativas: [], tabela: [] }),
    '/acme/dashboard/base': ok({ clientes: 0, novosClientes: ind(0), comWhatsapp: 0, optOut: 0, taxaOptOut: null, naoIdentificados: 0, porFilial: [] }),
  }
  mocks.get.mockImplementation((url: string) => (responses[url] ?? (() => Promise.reject(new Error(`sem mock: ${url}`))))())
})
afterEach(() => cleanup())

describe('abas por permissão', () => {
  it('vendedor vê Minhas filas e Meus resultados', () => {
    renderView()
    expect(tabNames()).toEqual(['Minhas filas', 'Meus resultados'])
  })

  it('gerente vê Time, Resultados e Campanhas', () => {
    mocks.permissions = new Set(['dashboard.view', 'dashboard.team', 'dashboard.results', 'dashboard.campaigns'])
    renderView()
    expect(tabNames()).toEqual(['Time', 'Resultados', 'Campanhas'])
  })

  it('diretoria vê Resultados, Base e Campanhas', () => {
    mocks.permissions = new Set(['dashboard.view', 'dashboard.team', 'dashboard.results', 'dashboard.base', 'dashboard.campaigns'])
    renderView()
    expect(tabNames()).toEqual(['Resultados', 'Base', 'Campanhas'])
  })

  it('sem dashboard.view mostra estado vazio sem abas', () => {
    mocks.permissions = new Set()
    renderView()
    expect(screen.queryAllByRole('tab')).toHaveLength(0)
    expect(screen.getByText('Nenhuma aba do dashboard disponível')).toBeTruthy()
  })
})

describe('aba "Por campanha"', () => {
  const withReport = () => {
    mocks.permissions = new Set(['dashboard.view', 'dashboard.campaign_report', 'dashboard.ranking', 'campaigns.view', 'campaigns.clients'])
    window.localStorage.setItem(DASHBOARD_TAB_STORAGE_KEY, 'por-campanha')
    responses['/acme/dashboard/campaign-report'] = ok(report)
  }

  it('entra no fim da lista de abas de cada papel', () => {
    mocks.permissions = new Set(['dashboard.view', 'dashboard.campaign_report'])
    renderView()
    expect(tabNames()).toEqual(['Minhas filas', 'Meus resultados', 'Por campanha'])
  })

  it('tem filtros próprios, um card por indicador de volume e o atalho leva os filtros ativos', async () => {
    withReport()
    renderView()
    expect(await screen.findByRole('region', { name: 'Funil da campanha' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: '7 dias' })).toBeNull()
    expect(document.querySelector('[data-indicator="Itens vendidos"]')?.textContent).toContain('12')
    expect(screen.getByRole('link', { name: /Ver clientes da campanha/ }).getAttribute('href')).toBe('/acme/campanhas/cmp1/clientes?filiais=f1')
    expect(screen.getAllByText('Milena Rocha (você)', { exact: false }).length).toBeGreaterThan(0)
  })

  it('cabeçalho: em envio "em andamento"; pausada "pausado", sem dizer que está em andamento (#133)', async () => {
    withReport()
    renderView()
    expect((await screen.findByText(/Disparo desde/)).textContent).toContain('Disparo desde 01/10/2026 · em andamento')
    cleanup()
    responses['/acme/dashboard/campaign-report'] = ok({ ...report, campanha: { ...report.campanha!, status: 'pausada' } })
    renderView()
    const line = (await screen.findByText(/Disparo desde/)).textContent
    expect(line).toContain('Disparo desde 01/10/2026 · pausado')
    expect(line).not.toContain('em andamento')
  })

  it('ranking alterna Minhas filiais × Empresa e ordena por volume', async () => {
    withReport()
    renderView()
    const ranking = await screen.findByRole('list', { name: 'Classificação' })
    expect(ranking.querySelectorAll('li')).toHaveLength(1)
    fireEvent.click(screen.getByRole('radio', { name: 'Empresa' }))
    const names = () => [...screen.getByRole('list', { name: 'Classificação' }).querySelectorAll('li')].map((li) => li.textContent)
    expect(names()[0]).toContain('Dani Angelis')
    fireEvent.click(screen.getByRole('radio', { name: 'Itens vendidos' }))
    expect(names()[0]).toContain('Milena Rocha')
  })

  it('mostra as metas da campanha inteira com ritmo, status, "Filtro atual" e o detalhamento Filial/Vendedor', async () => {
    withReport()
    responses['/acme/dashboard/campaign-report'] = ok({ ...report, metas: goals })
    renderView()
    const block = await screen.findByRole('region', { name: 'Metas da campanha' })
    // Logo abaixo do cabeçalho, antes dos indicadores.
    expect(block.compareDocumentPosition(document.querySelector('[data-indicator="Clientes"]')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    const financeira = screen.getByTestId('goal-g1')
    expect(financeira.querySelector('[data-testid="goal-percent"]')?.textContent).toBe('40%')
    expect(financeira.querySelector('[data-testid="goal-pace"]')?.getAttribute('data-pace')).toBe('33')
    expect(financeira.querySelector('[data-testid="goal-status"]')?.textContent).toBe('No ritmo')
    expect(screen.getByTestId('goal-current-filter').textContent?.replace(/\s/g, ' ')).toBe('Filtro atual: Londrina (PR) · R$ 42.000,00 (70% do realizado)')
    const rows = () => [...screen.getByRole('list', { name: /Meta financeira por/ }).querySelectorAll('li')]
    expect(rows().map((li) => li.getAttribute('data-filtrada'))).toEqual([null, 'true'])
    fireEvent.click(screen.getByRole('radio', { name: 'Vendedor' }))
    expect(rows().map((li) => li.textContent)[0]).toContain('Dani Angelis')
    expect(screen.getByTestId('goal-g2').textContent).toContain('Informado por Milena Rocha em 04/10/2026')
    expect(screen.getByTestId('goal-g3').textContent).toContain('Aguardando o realizado')
  })

  it('campanha sem metas mostra "Esta campanha não tem metas."', async () => {
    withReport()
    renderView()
    expect(await screen.findByText('Esta campanha não tem metas.')).toBeTruthy()
  })

  it('sem campanha disparada mostra o estado vazio', async () => {
    withReport()
    responses['/acme/dashboard/campaign-report'] = ok({ ...report, campanhas: [], campanha: null, relatorio: null, ranking: null })
    renderView()
    expect(await screen.findByText('Nenhuma campanha disparada ainda')).toBeTruthy()
  })
})

describe('aba "Agente Vendedor"', () => {
  const withAgent = (dto = agentDto()) => {
    mocks.permissions = new Set(['dashboard.view', 'dashboard.campaign_report', 'sales_agent.view'])
    window.localStorage.setItem(DASHBOARD_TAB_STORAGE_KEY, 'agente-vendedor')
    responses['/acme/dashboard/sales-agent'] = ok(dto)
    responses['/acme/dashboard/sales-agent/sessions'] = agentSessions
    responses['/acme/dashboard/campaign-report'] = ok(report)
  }

  it('entra depois de "Por campanha", só com a permissão e quando a empresa usa o agente', () => {
    mocks.permissions = new Set(['dashboard.view', 'dashboard.campaign_report', 'sales_agent.view'])
    renderView(true)
    expect(tabNames()).toEqual(['Minhas filas', 'Meus resultados', 'Por campanha', 'Agente Atendente'])
    cleanup()
    renderView(false)
    expect(tabNames()).not.toContain('Agente Atendente')
    cleanup()
    mocks.permissions = new Set(['dashboard.view', 'dashboard.campaign_report'])
    renderView(true)
    expect(tabNames()).not.toContain('Agente Atendente')
  })

  it('?aba=agente-vendedor (endereço antigo) vai para o caminho da aba, passa a ser a lembrada e mantém os filtros', async () => {
    withAgent()
    window.localStorage.clear()
    window.history.replaceState(null, '', '/acme/dashboard?aba=agente-vendedor&motivo=pedido_cotacao')
    renderView(true)
    await waitFor(() => expect(selectedTab()).toBe('Agente Atendente'))
    expect(window.localStorage.getItem(DASHBOARD_TAB_STORAGE_KEY)).toBe('agente-vendedor')
    expect(new URLSearchParams(window.location.search).get('aba')).toBeNull()
    expect(new URLSearchParams(window.location.search).get('motivo')).toBe('pedido_cotacao')
    expect(tabRouter.path).toBe('/acme/dashboard/agente-vendedor')
  })

  it('usa os períodos do dashboard e mostra a variação contra o período anterior', async () => {
    withAgent()
    renderView(true)
    await screen.findByRole('region', { name: 'Funil do agente' })
    expect(screen.getByRole('button', { name: 'Todo o período' })).toBeTruthy()
    expect(document.querySelector('[data-indicator="Atendimentos"] [data-variacao]')?.getAttribute('data-variacao')).toBe('25')
    expect(document.querySelector('[data-indicator="Valor convertido"] [data-variacao]')?.getAttribute('data-variacao')).toBe('100')
    expect(document.querySelector('[data-etapa="passados"]')).toBeNull()
    expect(document.querySelector('[data-indicator="Passados ao vendedor"]')?.textContent).toContain('Vendedor 5 · Bolsão 1')
    expect((await screen.findByRole('link', { name: /João Frota/ })).getAttribute('href')).toBe('/acme/atendimento?conversa=conv9')
  })

  it('"Todo o período": sem comparação, a variação não aparece', async () => {
    withAgent(agentDto({ comparacao: false }))
    renderView(true)
    await screen.findByRole('region', { name: 'Funil do agente' })
    expect(document.querySelector('[data-indicator="Atendimentos"] [data-tendencia]')).toBeNull()
  })

  it('clicar em "Produto não encontrado" filtra a aba e a lista por esse motivo', async () => {
    withAgent()
    renderView(true)
    const group = await screen.findByRole('group', { name: 'Filtrar por motivos de passagem' })
    fireEvent.click([...group.querySelectorAll('button')].find((button) => button.textContent === 'Produto não encontrado')!)
    expect(new URLSearchParams(window.location.search).get('motivo')).toBe('produto_nao_encontrado')
    await waitFor(() => {
      expect(mocks.get).toHaveBeenCalledWith('/acme/dashboard/sales-agent', expect.objectContaining({ params: expect.objectContaining({ motivo: 'produto_nao_encontrado' }) }))
      expect(mocks.get).toHaveBeenCalledWith('/acme/dashboard/sales-agent/sessions', expect.objectContaining({ params: expect.objectContaining({ motivo: 'produto_nao_encontrado' }) }))
    })
  })

  it('"Com jogadas × Controle" só aparece com atendimentos no grupo de controle', async () => {
    withAgent()
    renderView(true)
    await screen.findByRole('region', { name: 'Funil do agente' })
    expect(screen.queryByRole('region', { name: 'Com jogadas × Controle' })).toBeNull()
    cleanup()
    const group = { atendimentos: 5, taxaCotacao: 40, taxaConversao: 20, taxaJogadasAceitas: 20 }
    withAgent(agentDto({ grupos: { jogadas: group, controle: { ...group, atendimentos: 2 } } }))
    renderView(true)
    expect(await screen.findByRole('region', { name: 'Com jogadas × Controle' })).toBeTruthy()
  })

  it('sem atendimento no período: estado vazio com "Limpar filtros" quando há filtro', async () => {
    withAgent(agentDto({ totais: { ...agentDto().totais, atendimentos: ind(0, 3) } }))
    window.history.replaceState(null, '', '/acme/dashboard?segmento=inativo')
    renderView(true)
    expect(await screen.findByText('Nenhum atendimento no período')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Limpar filtros' }))
    expect(new URLSearchParams(window.location.search).get('segmento')).toBeNull()
  })

  it('Campanhas: colunas do agente com "—" quando ele não atendeu', async () => {
    mocks.permissions = new Set(['dashboard.view', 'dashboard.team', 'dashboard.results', 'dashboard.campaigns', 'sales_agent.view'])
    window.localStorage.setItem(DASHBOARD_TAB_STORAGE_KEY, 'campanhas')
    const row = { codigo: 'CMP-1', nome: 'Safra', status: 'ativa', disparos: 10, taxaResposta: 50, leads: 3, optOuts: 0, convertido: 0 }
    responses['/acme/dashboard/campaigns'] = ok<CampaignsDashboardDto>({ ativas: [], tabela: [{ ...row, id: 'c1', agenteAtendimentos: 4, agenteConversao: 25 }, { ...row, id: 'c2', codigo: 'CMP-2', agenteAtendimentos: null, agenteConversao: null }] })
    renderView()
    expect(await screen.findByText('Atendimentos do agente')).toBeTruthy()
    const cells = (column: string) => [...document.querySelectorAll(`[data-coluna="${column}"]`)].map((cell) => cell.textContent)
    expect(cells('agente-atendimentos')).toEqual(['4', '—'])
    expect(cells('agente-conversao')).toEqual(['25%', '—'])
  })
})

describe('última aba lembrada', () => {
  it('abre na aba salva e grava a nova escolha', () => {
    mocks.permissions = new Set(['dashboard.view', 'dashboard.team', 'dashboard.results', 'dashboard.campaigns'])
    window.localStorage.setItem(DASHBOARD_TAB_STORAGE_KEY, 'resultados')
    renderView()
    expect(selectedTab()).toBe('Resultados')
    expect(tabRouter.path).toBe('/acme/dashboard/resultados')
    fireEvent.click(screen.getByRole('tab', { name: 'Campanhas' }))
    expect(tabRouter.push).toHaveBeenCalledWith('/acme/dashboard/campanhas', { scroll: false })
    expect(window.localStorage.getItem(DASHBOARD_TAB_STORAGE_KEY)).toBe('campanhas')
    expect(selectedTab()).toBe('Campanhas')
  })

  it('cada aba no caminho (ZC-27): o caminho da aba vale sobre a lembrada; aba que o cargo não vê redireciona', () => {
    mocks.permissions = new Set(['dashboard.view', 'dashboard.team', 'dashboard.results', 'dashboard.campaigns'])
    window.localStorage.setItem(DASHBOARD_TAB_STORAGE_KEY, 'resultados')
    tabRouter.reset('/acme/dashboard/time')
    renderView()
    expect(selectedTab()).toBe('Time')
    expect(tabRouter.replace).not.toHaveBeenCalled()
    cleanup()
    // A aba aberta pelo caminho (Time) passou a ser a lembrada: é para ela que a aba proibida redireciona.
    tabRouter.reset('/acme/dashboard/base')
    renderView()
    expect(tabRouter.replace).toHaveBeenCalledWith('/acme/dashboard/time', { scroll: false })
  })

  it('aba salva que o cargo não permite cai na primeira disponível', () => {
    window.localStorage.setItem(DASHBOARD_TAB_STORAGE_KEY, 'base')
    renderView()
    expect(selectedTab()).toBe('Minhas filas')
  })
})

describe('filtros na URL', () => {
  it('trocar de aba preserva o período escolhido', async () => {
    renderView()
    fireEvent.click(screen.getByRole('button', { name: '7 dias' }))
    expect(new URLSearchParams(window.location.search).get('periodo')).toBe('7d')

    fireEvent.click(screen.getByRole('tab', { name: 'Meus resultados' }))
    expect(new URLSearchParams(window.location.search).get('periodo')).toBe('7d')
    expect(screen.getByRole('button', { name: '7 dias' }).getAttribute('aria-pressed')).toBe('true')
    await waitFor(() =>
      expect(mocks.get).toHaveBeenCalledWith('/acme/dashboard/my-results', expect.objectContaining({ params: expect.objectContaining({ periodo: '7d' }) })),
    )
  })

  it('período personalizado com datas trocadas na URL é corrigido para a ordem certa', async () => {
    window.history.replaceState(null, '', '/acme/dashboard?periodo=personalizado&de=2026-10-25&ate=2026-10-01')
    renderView()

    expect(screen.getByText('01/10/2026 - 25/10/2026')).toBeTruthy()
    await waitFor(() => expect(new URLSearchParams(window.location.search).get('de')).toBe('2026-10-01'))
    expect(new URLSearchParams(window.location.search).get('ate')).toBe('2026-10-25')
    await waitFor(() =>
      expect(mocks.get).toHaveBeenCalledWith('/acme/dashboard/my-day', expect.objectContaining({
        params: expect.objectContaining({ de: '2026-10-01T12:00:00.000-03:00', ate: '2026-10-25T12:00:00.000-03:00' }),
      })),
    )
    expect(mocks.get).not.toHaveBeenCalledWith('/acme/dashboard/my-day', expect.objectContaining({ params: expect.objectContaining({ de: '2026-10-25T12:00:00.000-03:00' }) }))
  })

  it('filtro de filial só aparece para quem alcança mais de uma filial', async () => {
    responses['/acme/branches'] = ok([
      { id: 'f1', codigo: '1', nome: 'Matriz', cidade: 'Goiânia', uf: 'GO', regional: null },
      { id: 'f2', codigo: '2', nome: 'Rio Verde', cidade: 'Rio Verde', uf: 'GO', regional: null },
    ])
    renderView()
    expect(await screen.findByText('Todas as filiais')).toBeTruthy()
  })
})

describe('estados independentes por aba', () => {
  it('erro em uma aba não afeta a outra e permite tentar novamente', async () => {
    responses['/acme/dashboard/my-day'] = () => Promise.reject(new Error('falhou'))
    renderView()
    expect(screen.getByLabelText('Carregando as suas filas').getAttribute('aria-busy')).toBe('true')
    expect(await screen.findByText('Não foi possível carregar as suas filas')).toBeTruthy()

    fireEvent.click(screen.getByRole('tab', { name: 'Meus resultados' }))
    expect(document.querySelector('[data-indicator="Convertido no período"]') ?? (await screen.findAllByText('Convertido no período'))[0]).toBeTruthy()
    expect(screen.queryByText('Não foi possível carregar as suas filas')).toBeNull()

    fireEvent.click(screen.getByRole('tab', { name: 'Minhas filas' }))
    const retry = await screen.findByRole('button', { name: /Tentar novamente/ })
    responses['/acme/dashboard/my-day'] = ok(myDay)
    fireEvent.click(retry)
    expect(await screen.findByText('Agro Norte')).toBeTruthy()
  })
})

describe('conteúdo das abas', () => {
  it('Minhas filas destaca filas críticas e liga as próximas ações ao atendimento', async () => {
    renderView()
    const link = await screen.findByRole('link', { name: /Agro Norte/ })
    expect(link.getAttribute('href')).toBe('/acme/atendimento?conversa=conv1')
    expect(screen.getByRole('link', { name: /Fazenda Sol/ }).getAttribute('href')).toBe('/acme/funil/c1')
    const critical = document.querySelector('[data-indicator="SLA estourado"]')
    expect(critical?.hasAttribute('data-critica')).toBe(true)
    expect(document.querySelector('[data-indicator="Aguardando resposta"]')?.hasAttribute('data-critica')).toBe(false)
  })

  it('Meus resultados mostra "sem base anterior" e "sem dado" em vez de zero', async () => {
    window.localStorage.setItem(DASHBOARD_TAB_STORAGE_KEY, 'meus-resultados')
    renderView()
    await screen.findAllByText('Convertido no período')
    expect(screen.getByRole('img', { name: 'Taxa de conversão: 25%' })).toBeTruthy()
    expect(screen.getByRole('img', { name: /Valor por estágio da carteira/ })).toBeTruthy()
    expect(document.querySelector('[data-indicator="Tempo médio de resposta"]')?.textContent).toContain('sem dado')
  })

  it('Resultados troca o "Em desenvolvimento" pelo card Metas das campanhas, com "Ver campanhas", e filial sem dado', async () => {
    mocks.permissions = new Set(['dashboard.view', 'dashboard.team', 'dashboard.results', 'dashboard.campaigns'])
    window.localStorage.setItem(DASHBOARD_TAB_STORAGE_KEY, 'resultados')
    renderView()
    const card = await screen.findByTestId('goals-summary-count')
    expect(card.textContent).toContain('2 de 5 campanhas atingiram a meta financeira')
    expect(screen.queryByText('Progresso da meta')).toBeNull()
    expect(screen.queryByText('Curva de progresso da meta')).toBeNull()
    expect(screen.queryByText(/Em desenvolvimento/)).toBeNull()
    expect(document.querySelector('[data-barra="Matriz"]')?.textContent).toContain('sem dado')
    fireEvent.click(screen.getByRole('button', { name: /Ver campanhas/ }))
    expect(selectedTab()).toBe('Campanhas')
  })

  it('Resultados sem campanha com meta financeira no período mostra o aviso', async () => {
    mocks.permissions = new Set(['dashboard.view', 'dashboard.team', 'dashboard.results', 'dashboard.campaigns'])
    window.localStorage.setItem(DASHBOARD_TAB_STORAGE_KEY, 'resultados')
    responses['/acme/dashboard/results'] = ok({ ...results, metasCampanhas: null })
    renderView()
    expect(await screen.findByText('Nenhuma campanha com meta no período.')).toBeTruthy()
  })

  it('Campanhas: coluna Meta financeira com % e status, "—" sem meta, e ordenação pela coluna', async () => {
    mocks.permissions = new Set(['dashboard.view', 'dashboard.team', 'dashboard.results', 'dashboard.campaigns'])
    window.localStorage.setItem(DASHBOARD_TAB_STORAGE_KEY, 'campanhas')
    responses['/acme/dashboard/campaigns'] = ok(campaignsTab)
    renderView()
    await screen.findByText('Batida', { exact: false })
    const cells = () => [...document.querySelectorAll('[data-testid="meta-financeira"]')].map((cell) => cell.textContent)
    expect(cells()).toEqual(['—', '20%Abaixo do ritmo', '110%Atingida'])
    fireEvent.click(screen.getByRole('button', { name: 'Ordenar por Meta financeira' }))
    expect(cells()).toEqual(['110%Atingida', '20%Abaixo do ritmo', '—'])
    fireEvent.click(screen.getByRole('button', { name: 'Ordenar por Meta financeira' }))
    // Sem meta fica sempre no fim.
    expect(cells()).toEqual(['20%Abaixo do ritmo', '110%Atingida', '—'])
  })

  it('Campanhas: card "Acompanhamento dos disparos" mostra pausadas sem chamá-las de ativas e, sem disparo, o vazio (#134)', async () => {
    mocks.permissions = new Set(['dashboard.view', 'dashboard.team', 'dashboard.results', 'dashboard.campaigns'])
    window.localStorage.setItem(DASHBOARD_TAB_STORAGE_KEY, 'campanhas')
    responses['/acme/dashboard/campaigns'] = ok<CampaignsDashboardDto>({
      ativas: [{ id: 'p1', codigo: 'CMP-0004', nome: 'Pausada', status: 'pausada', progresso: null, pausa: null, limitacao: null }],
      tabela: [],
    })
    renderView()
    await screen.findByText('Acompanhamento dos disparos')
    expect(screen.getByText('Agendadas, em envio e pausadas.')).toBeTruthy()
    expect(screen.queryByText('Campanhas ativas')).toBeNull()
    expect(screen.getByText('CMP-0004')).toBeTruthy()
    cleanup()
    responses['/acme/dashboard/campaigns'] = ok<CampaignsDashboardDto>({ ativas: [], tabela: [campaignsTab.tabela[0]!] })
    renderView()
    await screen.findByText('Nenhuma campanha agendada, em envio ou pausada.')
  })

  it('Meus resultados lista as campanhas em andamento da carteira com "Você: R$ …"; sem campanhas, o bloco não aparece', async () => {
    window.localStorage.setItem(DASHBOARD_TAB_STORAGE_KEY, 'meus-resultados')
    responses['/acme/dashboard/my-campaign-goals'] = ok(myGoals)
    renderView()
    const mine = await screen.findByTestId('goal-contribution')
    expect(mine.textContent?.replace(/\s/g, ' ')).toBe('Você: R$ 8.000,00')
    expect(screen.getByRole('region', { name: 'Metas das campanhas' })).toBeTruthy()
    cleanup()
    responses['/acme/dashboard/my-campaign-goals'] = ok({ campanhas: [] })
    renderView()
    await screen.findAllByText('Convertido no período')
    expect(screen.queryByRole('region', { name: 'Metas das campanhas' })).toBeNull()
  })
})

describe('página do dashboard', () => {
  it('slug inexistente ou sem acesso resulta em 404', async () => {
    mocks.companyContext.mockResolvedValue(null)
    await expect(DashboardScreen({ slug: 'nao-existe', aba: null })).rejects.toThrow('NEXT_NOT_FOUND')
    await expect(DashboardScreen({ slug: 'nao-existe', aba: 'resultados' })).rejects.toThrow('NEXT_NOT_FOUND')
  })
})
