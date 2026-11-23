import { beforeEach, describe, expect, it, vi } from 'vitest'
// Quadro do funil (ZC-29): o de fábrica; estes testes não exercitam a configuração.
vi.mock('@/features/funnel/services/funnel-board-service', async () => (await import('../../helpers/funnel-board')).funnelBoardServiceMock())
import { NextRequest } from 'next/server'

const IDX = {
  campaign: 'cccccccccccccccccccccccc',
  c1: 'c10000000000000000000001',
  c2: 'c20000000000000000000002',
  c3: 'c30000000000000000000003',
  l1: 'e10000000000000000000001',
  l2: 'e20000000000000000000002',
  tire: 'f10000000000000000000001',
  service: 'f20000000000000000000002',
  offerItem: 'd10000000000000000000001',
  indicator: 'a10000000000000000000001',
  seller2: '5e0000000000000000000002',
  seller3: '5e0000000000000000000003',
}

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  campaigns: [] as Array<Record<string, unknown>>,
  settings: null as Record<string, unknown> | null,
  agentSummaries: vi.fn(),
}))

const chain = (value: unknown) => {
  const query = { select: () => query, sort: () => query, limit: () => query, lean: () => Promise.resolve(value) }
  return query
}

const USER = '999999999999999999999999'
const BRANCH1 = '111111111111111111111111'
const BRANCH2 = '222222222222222222222222'
const day = (d: string) => new Date(`${d}T12:00:00-03:00`)

const recipients = [
  { clientId: IDX.c1, responsavelId: USER, status: 'entregue', enviadoEm: day('2026-10-01'), leadId: IDX.l1, respondeuEm: null },
  { clientId: IDX.c2, responsavelId: IDX.seller2, status: 'lida', enviadoEm: day('2026-10-02'), leadId: IDX.l2, respondeuEm: day('2026-10-02') },
  { clientId: IDX.c3, responsavelId: IDX.seller3, status: 'falha', enviadoEm: null, falha: { metaCode: 131026 }, leadId: null },
]
const leads = [
  { _id: IDX.l1, clientId: IDX.c1, filialId: BRANCH1, responsavelId: USER, etapa: 'convertido', campanhaOrigemId: IDX.campaign },
  { _id: IDX.l2, clientId: IDX.c2, filialId: BRANCH1, responsavelId: IDX.seller2, etapa: 'convertido', campanhaOrigemId: IDX.campaign },
]
const clients = [
  { _id: IDX.c1, razaoSocial: 'Transportes Bom Jesus', nomeFantasia: null, documento: '12345678000190', filialId: BRANCH1, vendedorId: USER },
  { _id: IDX.c2, razaoSocial: 'Agro Vale Verde', nomeFantasia: null, documento: '98765432000110', filialId: BRANCH1, vendedorId: IDX.seller2 },
  { _id: IDX.c3, razaoSocial: 'Rodocargas Norte', nomeFantasia: null, documento: '11222333000144', filialId: BRANCH2, vendedorId: IDX.seller3 },
]
const quotes = [
  { leadId: IDX.l1, total: 1000, itens: [{ productId: IDX.tire, offerItemId: 'x', quantidade: 4 }, { productId: IDX.service, offerItemId: 'y', quantidade: 1 }] },
  // Item antigo, sem productId: o produto vem do item da oferta.
  { leadId: IDX.l2, total: 2000, itens: [{ productId: null, offerItemId: IDX.offerItem, quantidade: 2 }] },
]

vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/Campaign', () => ({
  Campaign: {
    find: () => chain(mocks.campaigns),
    findOne: (filter: { _id: unknown }) => chain(mocks.campaigns.find((item) => String(item._id) === String(filter._id)) ?? null),
  },
}))
vi.mock('@/features/campaigns/services/channel-limit-service', () => ({ getChannelLimit: async () => ({ limite: 1000 }) }))
vi.mock('@/lib/db/models/CampaignRecipient', () => ({ CampaignRecipient: { find: () => chain(recipients) } }))
vi.mock('@/lib/db/models/Lead', () => ({ Lead: { find: () => chain(leads) } }))
vi.mock('@/lib/db/models/Client', () => ({ Client: { find: () => chain(clients) } }))
vi.mock('@/lib/db/models/Quote', () => ({ Quote: { find: () => chain(quotes) } }))
vi.mock('@/lib/db/models/LeadEvent', () => ({
  LeadEvent: { find: () => chain([{ leadId: IDX.l2, em: day('2026-10-05') }, { leadId: IDX.l1, em: day('2026-10-02') }]) },
}))
vi.mock('@/lib/db/models/Offer', () => ({ Offer: { find: () => chain([{ itens: [{ _id: IDX.offerItem, productId: IDX.tire }] }]) } }))
vi.mock('@/lib/db/models/Product', () => ({
  Product: { find: () => chain([{ _id: IDX.tire, categoria: 'Pneus de Carga' }, { _id: IDX.service, categoria: 'Serviços' }]) },
}))
vi.mock('@/lib/db/models/Branch', () => ({
  Branch: { find: () => chain([{ _id: BRANCH1, nome: 'Londrina', cidade: 'Londrina', uf: 'PR', regionalId: 'r1' }, { _id: BRANCH2, nome: 'Sinop', cidade: 'Sinop', uf: 'MT', regionalId: 'r2' }]) },
}))
vi.mock('@/lib/db/models/Region', () => ({ Region: { find: () => chain([{ _id: 'r1', nome: 'Paraná' }, { _id: 'r2', nome: 'Mato Grosso' }]) } }))
vi.mock('@/lib/db/models/DashboardSettings', () => ({ DashboardSettings: { findOne: () => chain(mocks.settings) } }))
vi.mock('@/features/dashboard/services/sales-agent-dashboard', () => ({ agentCampaignSummaries: mocks.agentSummaries }))
vi.mock('@/features/users/services/user-display-names', () => ({
  userDisplayNames: async (ids: Iterable<string>) => new Map([...ids].map((id) => [id, id === USER ? 'Milena Rocha' : `Vendedor ${id.slice(-1)}`])),
}))
vi.mock('@/features/campaigns/services/campaign-service', async () => {
  const { DomainError } = await import('@/lib/auth/company-route')
  return {
    campaignScopeFilter: async () => ({}),
    findCampaign: async (_ctx: unknown, id: string) => {
      const campaign = mocks.campaigns.find((item) => item._id === id)
      if (!campaign) throw new DomainError(404, 'Campanha não encontrada')
      return campaign
    },
  }
})

import { GET as reportRoute } from '@/app/api/[slug]/dashboard/campaign-report/route'
import { GET as clientsRoute } from '@/app/api/[slug]/campaigns/[id]/clients/route'
import { GET as myGoalsRoute } from '@/app/api/[slug]/dashboard/my-campaign-goals/route'
import { campaignReport } from '@/features/dashboard/services/campaign-report'
import { myCampaignGoals } from '@/features/dashboard/services/my-campaign-goals'
import { AuthorizationError } from '@/lib/auth/errors'
import { buildAuthContext, buildCompanyContext } from '@/lib/auth/context'
import { getBootstrapRolePermissions } from '@/lib/permissions/bootstrap-roles'
import { companyCtx, makeCompany, makeRoleRow, makeUser, vinculo, IDS } from '../../helpers/auth'

const now = new Date('2026-10-06T18:00:00Z')
const campaign = { _id: IDX.campaign, codigo: 'CMP-014', nome: 'Mês do Caminhoneiro', status: 'em_disparo', disparo: { iniciadoEm: day('2026-10-01'), concluidoEm: null } }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.agentSummaries.mockResolvedValue(new Map())
  mocks.campaigns = [campaign]
  mocks.settings = { prazoNaoEntregueHoras: 24, indicadoresVolume: [{ _id: IDX.indicator, nome: 'Itens vendidos', unidade: 'un', categorias: ['pneus de carga'], ativo: true }] }
})

describe('relatório por campanha', () => {
  it('abre a campanha mais recente com indicadores, volume só das categorias configuradas e motivos com o código da Meta', async () => {
    const dto = await campaignReport(companyCtx(['diretoria']), {}, now)
    expect(dto.campanha?.codigo).toBe('CMP-014')
    expect(dto.indicadoresVolume).toEqual([{ id: IDX.indicator, nome: 'Itens vendidos', unidade: 'un' }])
    // 4 do item com produto + 2 do item antigo (pela oferta); o serviço não entra no volume, só no valor.
    expect(dto.relatorio?.kpis).toMatchObject({ clientes: 3, contatados: 2, naoContatados: 1, convertidos: 2, valor: 3000, volumes: { [IDX.indicator]: 6 } })
    expect(dto.relatorio?.motivos.find((item) => item.motivo === 'sem_whatsapp')?.total).toBe(1)
    expect(JSON.stringify(dto)).not.toContain('Bom Jesus')
  })

  it('Agente Vendedor nesta campanha: aparece só quando o agente atendeu clientes da campanha, no recorte de dias', async () => {
    expect((await campaignReport(companyCtx(['diretoria']), {}, now)).agente).toBeNull()
    const summary = { atendimentos: 3, passagens: 2, cotacoes: 2, convertidos: 1, taxaConversao: 33.3, valorConvertido: 1500 }
    mocks.agentSummaries.mockResolvedValue(new Map([[IDX.campaign, summary]]))
    const dto = await campaignReport(companyCtx(['diretoria']), { de: '2026-10-05', ate: '2026-10-06' }, now)
    expect(dto.agente).toEqual(summary)
    expect(mocks.agentSummaries).toHaveBeenLastCalledWith(expect.anything(), [IDX.campaign], expect.objectContaining({ window: expect.objectContaining({ inicio: expect.any(Date), fim: expect.any(Date) }) }))
    // Sem `sales_agent.view` o serviço devolve `null`: o bloco não aparece.
    mocks.agentSummaries.mockResolvedValue(null)
    expect((await campaignReport(companyCtx(['vendedor']), {}, now)).agente).toBeNull()
  })

  it('sem indicador configurado não há volume', async () => {
    mocks.settings = null
    const dto = await campaignReport(companyCtx(['diretoria']), {}, now)
    expect(dto.indicadoresVolume).toEqual([])
    expect(dto.relatorio?.kpis.volumes).toEqual({})
  })

  it('o recorte de dias vale para convertidos, valor e volume (dia em que o lead foi para Convertido)', async () => {
    const dto = await campaignReport(companyCtx(['diretoria']), { de: '2026-10-05', ate: '2026-10-06' }, now)
    expect(dto.periodo).toEqual({ de: '2026-10-05', ate: '2026-10-06' })
    expect(dto.relatorio?.kpis).toMatchObject({ clientes: 3, convertidos: 1, valor: 2000, volumes: { [IDX.indicator]: 2 } })
  })

  it('Vendedor vê só a própria carteira, sem filtro de vendedor; o ranking mostra todos com "você"', async () => {
    const dto = await campaignReport(companyCtx(['vendedor']), { vendedor: [IDX.seller2] }, now)
    expect(dto.relatorio?.kpis.clientes).toBe(1)
    expect(dto.opcoes.vendedorVisivel).toBe(false)
    expect(dto.filtros.vendedor).toEqual([])
    expect(dto.ranking?.empresa.map((entry) => [entry.nome, entry.voce])).toEqual(
      expect.arrayContaining([['Milena Rocha', true], ['Vendedor 2', false]]),
    )
  })

  it('filtro editado na URL fora do escopo é descartado; ranking em "Minhas filiais" ignora o filtro de vendedor', async () => {
    const dto = await campaignReport(companyCtx(['gerente']), { filial: [BRANCH2], vendedor: [USER] }, now)
    expect(dto.filtros.filial).toEqual([])
    expect(dto.relatorio?.kpis.clientes).toBe(1)
    expect(dto.ranking?.podeAlternar).toBe(true)
    expect(dto.ranking?.filiais?.map((entry) => entry.nome).sort()).toEqual(['Milena Rocha', 'Vendedor 2'])
  })


  it('sem campanha disparada → relatório vazio', async () => {
    mocks.campaigns = []
    const dto = await campaignReport(companyCtx(['diretoria']), {}, now)
    expect(dto).toMatchObject({ campanha: null, relatorio: null })
  })

  it('rota: sem a permissão → 403; slug inexistente → 404', async () => {
    const req = new NextRequest('http://x/api/acme/dashboard/campaign-report')
    const params = { params: Promise.resolve({ slug: 'acme' }) }
    mocks.requireCompany.mockResolvedValueOnce(companyCtx(['sem-cargo']))
    expect((await reportRoute(req, params)).status).toBe(403)
    mocks.requireCompany.mockRejectedValueOnce(new AuthorizationError(404))
    expect((await reportRoute(req, params)).status).toBe(404)
  })
})

describe('clientes da campanha', () => {
  const req = (id: string, qs = '') => new NextRequest(`http://x/api/acme/campaigns/${id}/clients${qs}`)
  const params = (id: string) => ({ params: Promise.resolve({ slug: 'acme', id }) })

  it('lista um cliente por linha com contato, etapa, valor e volume, no escopo de clientes', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['diretoria']))
    const body = await (await clientsRoute(req(IDX.campaign), params(IDX.campaign))).json()
    expect(body.data.clientes).toHaveLength(3)
    expect(body.data.clientes.find((item: { clientId: string }) => item.clientId === IDX.c1)).toMatchObject({ contatado: true, etapa: 'convertido', valor: 1000, volumes: { [IDX.indicator]: 4 } })
    expect(body.data.clientes.find((item: { clientId: string }) => item.clientId === IDX.c3)).toMatchObject({ contatado: false, motivo: 'sem_whatsapp' })

    mocks.requireCompany.mockResolvedValue(companyCtx(['vendedor']))
    const own = await (await clientsRoute(req(IDX.campaign), params(IDX.campaign))).json()
    expect(own.data.clientes.map((item: { clientId: string }) => item.clientId)).toEqual([IDX.c1])
  })

  it('alternativa não aceita na conversão fica fora do volume (#122)', async () => {
    const itens = quotes[0]!.itens as Array<Record<string, unknown>>
    itens.push({ productId: IDX.tire, offerItemId: 'z', quantidade: 4, aceito: false })
    try {
      mocks.requireCompany.mockResolvedValue(companyCtx(['diretoria']))
      const body = await (await clientsRoute(req(IDX.campaign), params(IDX.campaign))).json()
      expect(body.data.clientes.find((item: { clientId: string }) => item.clientId === IDX.c1)).toMatchObject({ volumes: { [IDX.indicator]: 4 } })
    } finally {
      itens.pop()
    }
  })

  it('campanha fora do escopo → 404; slug sem acesso → 404', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['diretoria']))
    expect((await clientsRoute(req('dddddddddddddddddddddddd'), params('dddddddddddddddddddddddd'))).status).toBe(404)
    mocks.requireCompany.mockRejectedValueOnce(new AuthorizationError(404))
    expect((await clientsRoute(req(IDX.campaign), params(IDX.campaign))).status).toBe(404)
  })
})

describe('metas da campanha no dashboard (issue #69)', () => {
  const GOALS = {
    financeira: 'a20000000000000000000001',
    conversao: 'a20000000000000000000002',
    acionamento: 'a20000000000000000000003',
    visitas: 'a20000000000000000000004',
    brindes: 'a20000000000000000000005',
  }
  const withGoals = {
    ...campaign,
    periodo: { inicio: '2026-10-01', fim: '2026-10-30' },
    disparo: { iniciadoEm: day('2026-10-01'), concluidoEm: null, planoEnvio: { total: 3, dias: [{ data: '2026-10-01', envios: 1, inicio: '08:30', fim: '17:30' }, { data: '2026-10-07', envios: 2, inicio: '08:30', fim: '17:30' }] } },
    metas: [
      { goalTypeId: GOALS.financeira, nome: 'Meta financeira', tipoValor: 'moeda', metrica: 'financeira', valor: 10000 },
      { goalTypeId: GOALS.conversao, nome: 'Meta de conversão', tipoValor: 'percentual', metrica: 'conversao', valor: 50 },
      { goalTypeId: GOALS.acionamento, nome: 'Meta de acionamento', tipoValor: 'percentual', metrica: 'acionamento', valor: 90 },
      { goalTypeId: GOALS.visitas, nome: 'Visitas', tipoValor: 'numero', metrica: null, valor: 40, realizado: 12, realizadoEm: day('2026-10-04'), realizadoPor: USER },
      { goalTypeId: GOALS.brindes, nome: 'Brindes', tipoValor: 'numero', metrica: null, valor: 5 },
    ],
  }
  const goal = (dto: Awaited<ReturnType<typeof campaignReport>>, id: string) => dto.metas!.find((item) => item.goalTypeId === id)!

  beforeEach(() => {
    mocks.campaigns = [withGoals]
  })

  it('mostra meta × realizado da campanha inteira com ritmo, status e o detalhamento por filial e vendedor', async () => {
    const dto = await campaignReport(companyCtx(['diretoria']), {}, now)
    // Dia 6 de 30: ritmo = 20% da meta.
    expect(goal(dto, GOALS.financeira)).toMatchObject({ realizado: 3000, ritmoEsperado: 2000, status: 'no_ritmo' })
    expect(goal(dto, GOALS.conversao)).toMatchObject({ realizado: 100, status: 'atingida' })
    // Plano previa 1 de 3 envios até agora → ritmo de 30%; acionados 2 de 3.
    expect(goal(dto, GOALS.acionamento)).toMatchObject({ realizado: 66.7, ritmoEsperado: 30, status: 'no_ritmo', detalhe: null })
    expect(goal(dto, GOALS.visitas)).toMatchObject({ realizado: 12, realizadoPorNome: 'Milena Rocha', ritmoEsperado: null, status: null, detalhe: null })
    expect(goal(dto, GOALS.brindes)).toMatchObject({ realizado: null, status: 'aguardando' })
    const detalhe = goal(dto, GOALS.financeira).detalhe!
    expect(detalhe.filtro).toBeNull()
    expect(detalhe.filiais).toEqual([{ id: BRANCH1, nome: 'Londrina (PR)', realizado: 3000, taxa: null, participacao: 100, filtrada: false }])
    expect(detalhe.vendedores?.map((row) => [row.nome, row.realizado, row.participacao])).toEqual([['Vendedor 2', 2000, 66.7], ['Milena Rocha', 1000, 33.3]])
    expect(goal(dto, GOALS.conversao).detalhe?.filiais[0]).toMatchObject({ realizado: 2, taxa: 100 })
  })

  it('abaixo do ritmo quando o realizado não acompanha os dias passados; encerrada abaixo da meta = não atingida', async () => {
    mocks.campaigns = [{ ...withGoals, metas: [{ ...withGoals.metas[0], valor: 30000 }] }]
    // Dia 6 de 30: ritmo de R$ 6.000,00 contra R$ 3.000,00 realizados.
    expect(goal(await campaignReport(companyCtx(['diretoria']), {}, now), GOALS.financeira)).toMatchObject({ ritmoEsperado: 6000, status: 'abaixo_ritmo' })
    mocks.campaigns = [{ ...withGoals, status: 'concluida', periodo: { inicio: '2026-09-01', fim: '2026-10-05' }, metas: [{ ...withGoals.metas[0], valor: 30000 }] }]
    expect(goal(await campaignReport(companyCtx(['diretoria']), {}, now), GOALS.financeira)).toMatchObject({ ritmoEsperado: null, status: 'nao_atingida' })
  })

  it('com filtro, a meta e o realizado continuam os da campanha inteira; aparece o "Filtro atual" e as linhas filtradas ficam destacadas', async () => {
    const dto = await campaignReport(companyCtx(['diretoria'], [BRANCH1, BRANCH2]), { filial: [BRANCH1], vendedor: [USER] }, now)
    const financeira = goal(dto, GOALS.financeira)
    expect(financeira.realizado).toBe(3000)
    expect(financeira.detalhe?.filtro).toEqual({ rotulo: 'Milena Rocha', realizado: 1000, participacao: 33.3 })
    expect(financeira.detalhe?.filiais.find((row) => row.id === BRANCH1)?.filtrada).toBe(true)
    expect(financeira.detalhe?.vendedores?.filter((row) => row.filtrada).map((row) => row.nome)).toEqual(['Milena Rocha'])
  })

  it('sem dashboard.ranking não há detalhamento por vendedor; campanha sem metas → null', async () => {
    const semRanking = makeRoleRow('diretoria', { permissoes: getBootstrapRolePermissions('diretoria').filter((key) => key !== 'dashboard.ranking') })
    const ctx = buildCompanyContext(buildAuthContext(makeUser([], [vinculo(IDS.companyA, [BRANCH1])], { cargos: [semRanking] })), makeCompany())!
    const dto = await campaignReport(ctx, {}, now)
    expect(goal(dto, GOALS.financeira).detalhe).toMatchObject({ vendedores: null })
    expect(goal(dto, GOALS.financeira).detalhe?.filiais).toHaveLength(1)
    mocks.campaigns = [campaign]
    expect((await campaignReport(companyCtx(['diretoria']), {}, now)).metas).toBeNull()
  })

  it('Meus resultados: campanhas em andamento com a minha carteira, com a meta inteira e só a minha contribuição', async () => {
    const dto = await myCampaignGoals(companyCtx(['vendedor']), now)
    expect(dto.campanhas).toHaveLength(1)
    expect(dto.campanhas[0]).toMatchObject({ codigo: 'CMP-014', voce: { valor: 1000, convertidos: 1 } })
    expect(dto.campanhas[0]!.metas.find((item) => item.goalTypeId === GOALS.financeira)).toMatchObject({ realizado: 3000, status: 'no_ritmo' })
    expect(JSON.stringify(dto)).not.toContain('Vendedor 2')
  })

  it('Meus resultados: sem clientes da carteira na campanha, a lista vem vazia; slug sem acesso → 404', async () => {
    const outro = buildCompanyContext(buildAuthContext(makeUser(['vendedor'], [vinculo(IDS.companyA, [BRANCH1])], { _id: { toString: () => '777777777777777777777777' } })), makeCompany())!
    expect((await myCampaignGoals(outro, now)).campanhas).toEqual([])
    mocks.requireCompany.mockRejectedValueOnce(new AuthorizationError(404))
    expect((await myGoalsRoute(new NextRequest('http://x/api/acme/dashboard/my-campaign-goals'), { params: Promise.resolve({ slug: 'acme' }) })).status).toBe(404)
  })
})
