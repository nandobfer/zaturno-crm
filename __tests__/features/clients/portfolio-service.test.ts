import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { Types } from 'mongoose'
import { findChain, matchesFilter } from '../../helpers/mongo-filter'

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  clients: [] as Array<Record<string, unknown>>,
  contacts: [] as Array<Record<string, unknown>>,
  leads: [] as Array<Record<string, unknown>>,
  tasks: [] as Array<Record<string, unknown>>,
  appointments: [] as Array<Record<string, unknown>>,
  rules: null as unknown,
  coverages: [] as Array<Record<string, unknown>>,
  returnSettings: { ativa: true, diasSemContato: 90, diasAviso: 15 },
  importance: { corteAlta: 80, corteMedia: 95, atrasadasPrimeiro: true },
}))

vi.mock('@/features/visits/services/visit-settings-service', () => ({ getVisitSettings: async () => ({ ativo: false, raioMetros: 300, checkinAtrasado: false, ciclo: { alta: 15, media: 30, baixa: 60, sem_compra: 90 }, motivosSemVenda: [], formulario: [], lembreteTemplate: null }) }))
vi.mock('@/features/client-importance/services/importance-service', () => ({ getImportanceSettings: vi.fn(async () => mocks.importance) }))

vi.mock('@/lib/db/models/PortfolioCoverage', () => ({ PortfolioCoverage: { find: (filter: Record<string, unknown>) => findChain(() => mocks.coverages, filter) } }))
vi.mock('@/features/portfolios/services/settings-service', () => ({ getReturnSettings: vi.fn(async () => mocks.returnSettings) }))
vi.mock('@/lib/auth/coverage-scope', () => ({ coveredTitularIds: vi.fn(async () => []) }))

vi.mock('@/features/classificador/services/settings-store', () => ({ activeClassificador: async () => null }))
vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/Branch', () => ({ Branch: { find: (filter: Record<string, unknown>) => findChain(() => [{ _id: new Types.ObjectId('111111111111111111111111'), companyId: 'aaaaaaaaaaaaaaaaaaaaaaaa', nome: 'Cascavel' }], filter) } }))
vi.mock('@/lib/db/models/Client', () => ({
  Client: {
    find: (filter: Record<string, unknown>) => findChain(() => mocks.clients, filter),
    countDocuments: async (filter: Record<string, unknown>) => mocks.clients.filter((client) => matchesFilter(client, filter)).length,
  },
}))
vi.mock('@/lib/db/models/Contact', () => ({ Contact: { find: (filter: Record<string, unknown>) => findChain(() => mocks.contacts, filter) } }))
vi.mock('@/lib/db/models/Lead', () => ({ Lead: { find: (filter: Record<string, unknown>) => findChain(() => mocks.leads, filter) } }))
vi.mock('@/lib/db/models/Task', () => ({ Task: { find: (filter: Record<string, unknown>) => findChain(() => mocks.tasks, filter) } }))
vi.mock('@/lib/db/models/Appointment', () => ({ Appointment: { find: (filter: Record<string, unknown>) => findChain(() => mocks.appointments, filter) } }))
vi.mock('@/lib/db/models/AppointmentType', () => ({ AppointmentType: { find: (filter: Record<string, unknown>) => findChain(() => [], filter) } }))
vi.mock('@/features/users/services/user-display-names', () => ({ userDisplayNames: vi.fn(async () => new Map([[SELLER, 'Ana'], [USER, 'Usuário Teste']])) }))
vi.mock('@/features/users/services/company-members', () => ({ isCompanyMember: vi.fn(async () => true) }))
vi.mock('@/features/clients/services/purchase-status-service', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/clients/services/purchase-status-service')>()),
  getPurchaseRules: vi.fn(async () => mocks.rules),
}))

import { listPortfolio } from '@/features/clients/services/portfolio-service'
import { portfolioQuerySchema } from '@/features/clients/schemas'
import { GET as portfolioRoute } from '@/app/api/[slug]/clients/portfolio/route'
import { AuthorizationError } from '@/lib/auth/errors'
import { companyCtx, IDS } from '../../helpers/auth'

const NOW = new Date('2026-10-21T12:00:00Z')
const USER = IDS.user
const SELLER = '444444444444444444444444'
const BRANCH2 = IDS.branch2
const query = (input: Record<string, unknown> = {}) => portfolioQuerySchema.parse(input)
const id = (n: number) => new Types.ObjectId(n.toString(16).padStart(24, '0'))
const monthsAgo = (months: number) => {
  const date = new Date(NOW)
  date.setMonth(date.getMonth() - months)
  return date
}

/** Cliente da empresa A na filial 1. */
function client(n: number, razaoSocial: string, vendedorId: string | null, ultimaCompraEm: Date | null, extra: Record<string, unknown> = {}) {
  return { _id: id(n), companyId: IDS.companyA, filialId: new Types.ObjectId(IDS.branch1), vendedorId: vendedorId ? new Types.ObjectId(vendedorId) : null, razaoSocial, busca: razaoSocial.toLowerCase(), cidade: 'Cascavel', uf: 'PR', ultimaCompraEm, ...extra }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.contacts = []
  mocks.leads = []
  mocks.tasks = []
  mocks.appointments = []
  mocks.coverages = []
  mocks.returnSettings = { ativa: true, diasSemContato: 90, diasAviso: 15 }
  mocks.importance = { corteAlta: 80, corteMedia: 95, atrasadasPrimeiro: true }
  // Regra padrão (6/12 meses): ativo até 6 meses, em risco até 12, inativo depois.
  mocks.rules = { empresa: { ativoMeses: 6, inativoMeses: 12 }, filiais: new Map() }
  mocks.clients = [
    client(1, 'Ativo recente', USER, monthsAgo(1)),
    client(2, 'Em risco novo', USER, monthsAgo(7)),
    client(3, 'Sem compra B', USER, null),
    client(4, 'Inativo', USER, monthsAgo(20)),
    client(5, 'Em risco antigo', USER, monthsAgo(11)),
    client(6, 'Ativo antigo', USER, monthsAgo(5)),
    client(7, 'Sem compra A', USER, null),
    client(8, 'Inativo antigo', USER, monthsAgo(30)),
    client(9, 'Sem vendedor', null, monthsAgo(9)),
    client(10, 'Da Ana', SELLER, monthsAgo(8)),
    client(11, 'Da Ana em outra filial', SELLER, monthsAgo(8), { filialId: new Types.ObjectId(BRANCH2) }),
    client(12, 'Outra empresa', USER, monthsAgo(8), { companyId: IDS.companyB }),
  ]
})

const names = (result: { items: Array<{ razaoSocial: string }> }) => result.items.map((item) => item.razaoSocial)

describe('Minha carteira (critérios de aceite)', () => {
  it('vendedor com 8 clientes vê os 8: Em risco primeiro (compra mais antiga no topo), depois Inativo, Ativo e Sem compra', async () => {
    const result = await listPortfolio(companyCtx(['vendedor']), query(), NOW)
    expect(names(result)).toEqual(['Em risco antigo', 'Em risco novo', 'Inativo antigo', 'Inativo', 'Ativo antigo', 'Ativo recente', 'Sem compra A', 'Sem compra B'])
    expect(result).toMatchObject({ total: 8, nextOffset: null, visao: 'minha', podeVerEquipe: false })
    expect(result.items[0]).toMatchObject({ cidade: 'Cascavel', uf: 'PR', filialNome: 'Cascavel', situacaoCompra: { status: 'em_risco' } })
  })

  it('cliente sem vendedor não aparece na aba Minha carteira (fica no Bolsão)', async () => {
    const result = await listPortfolio(companyCtx(['vendedor']), query(), NOW)
    expect(names(result)).not.toContain('Sem vendedor')
    expect(names(result)).not.toContain('Da Ana')
    expect(names(result)).not.toContain('Outra empresa')
  })

  it('a página atravessa os grupos de situação sem repetir nem pular clientes', async () => {
    const ctx = companyCtx(['vendedor'])
    const first = await listPortfolio(ctx, query({ limit: 3 }), NOW)
    const second = await listPortfolio(ctx, query({ limit: 3, offset: 3 }), NOW)
    const third = await listPortfolio(ctx, query({ limit: 3, offset: 6 }), NOW)
    expect([...names(first), ...names(second), ...names(third)]).toEqual(['Em risco antigo', 'Em risco novo', 'Inativo antigo', 'Inativo', 'Ativo antigo', 'Ativo recente', 'Sem compra A', 'Sem compra B'])
    expect([first.nextOffset, second.nextOffset, third.nextOffset]).toEqual([3, 6, null])
  })

  it('gerente em "Da equipe" vê os clientes com vendedor das filiais dele, com o nome do vendedor', async () => {
    const result = await listPortfolio(companyCtx(['gerente']), query({ visao: 'equipe' }), NOW)
    expect(names(result)).toContain('Da Ana')
    expect(names(result)).not.toContain('Da Ana em outra filial')
    expect(names(result)).not.toContain('Sem vendedor')
    expect(result.items.find((item) => item.razaoSocial === 'Da Ana')).toMatchObject({ vendedorId: SELLER, vendedorNome: 'Ana' })
    expect(result.podeVerEquipe).toBe(true)
  })

  it('Diretoria vê a equipe da empresa toda e o filtro de vendedor só restringe', async () => {
    const all = await listPortfolio(companyCtx(['diretoria'], []), query({ visao: 'equipe' }), NOW)
    expect(names(all)).toEqual(expect.arrayContaining(['Da Ana', 'Da Ana em outra filial']))
    const ana = await listPortfolio(companyCtx(['diretoria'], []), query({ visao: 'equipe', vendedor: [SELLER] }), NOW)
    expect(names(ana).sort()).toEqual(['Da Ana', 'Da Ana em outra filial'])
  })

  it('vendedor (carteira restrita) não pode pedir "Da equipe": 403', async () => {
    await expect(listPortfolio(companyCtx(['vendedor']), query({ visao: 'equipe' }), NOW)).rejects.toMatchObject({ status: 403, code: 'PORTFOLIO_TEAM_FORBIDDEN' })
  })

  it('cliente com lead em andamento vem com o lead (o menu mostra "Abrir lead"); lead convertido não conta', async () => {
    mocks.leads = [
      { _id: id(100), companyId: new Types.ObjectId(IDS.companyA), clientId: id(2), etapa: 'lead', emAndamento: true },
      { _id: id(101), companyId: new Types.ObjectId(IDS.companyA), clientId: id(5), etapa: 'convertido', emAndamento: false },
    ]
    const result = await listPortfolio(companyCtx(['vendedor']), query(), NOW)
    expect(result.items.find((item) => item.razaoSocial === 'Em risco novo')!.lead).toEqual({ id: String(id(100)), etapa: 'lead' })
    expect(result.items.find((item) => item.razaoSocial === 'Em risco antigo')!.lead).toBeNull()
  })
})

describe('filtros e ordens', () => {
  it('situação de compra com mais de uma opção mantém a ordem de prioridade', async () => {
    const result = await listPortfolio(companyCtx(['vendedor']), query({ compras: ['ativo', 'inativo'] }), NOW)
    expect(names(result)).toEqual(['Inativo antigo', 'Inativo', 'Ativo antigo', 'Ativo recente'])
  })

  it('sem a faixa "Em risco" em nenhuma regra, em_risco é ignorado e os clientes contam como inativos', async () => {
    mocks.rules = { empresa: { ativoMeses: 6, inativoMeses: 6 }, filiais: new Map() }
    const result = await listPortfolio(companyCtx(['vendedor']), query({ compras: ['em_risco'] }), NOW)
    expect(result.faixaEmRisco).toBe(false)
    expect(names(result).slice(0, 4)).toEqual(['Inativo antigo', 'Inativo', 'Em risco antigo', 'Em risco novo'])
    expect(result.total).toBe(8)
  })

  it('busca ignora acento e maiúsculas', async () => {
    mocks.clients.push(client(13, 'Agropecuária São João', USER, null, { busca: 'agropecuaria sao joao' }))
    const result = await listPortfolio(companyCtx(['vendedor']), query({ busca: 'SÃO JOÃO' }), NOW)
    expect(names(result)).toEqual(['Agropecuária São João'])
  })

  it('busca pelo celular ou fixo de um contato ativo, só dentro da carteira (#129)', async () => {
    const contact = (clientId: Types.ObjectId, extra: Record<string, unknown>) => ({ companyId: IDS.companyA, clientId, celular: null, telefone: null, arquivadoEm: null, ...extra })
    mocks.contacts = [
      contact(id(6), { celular: '+5511999990001' }),
      contact(id(10), { celular: '+5511999990001' }), // da Ana: fora da carteira do vendedor
      contact(id(4), { telefone: '+554133330000' }),
      contact(id(2), { celular: '+5543900000001', arquivadoEm: NOW }),
    ]
    expect(names(await listPortfolio(companyCtx(['vendedor']), query({ busca: '(11) 99999-0001' }), NOW))).toEqual(['Ativo antigo'])
    expect(names(await listPortfolio(companyCtx(['vendedor']), query({ busca: '4133330000' }), NOW))).toEqual(['Inativo'])
    // Contato arquivado não encontra o cliente.
    expect(names(await listPortfolio(companyCtx(['vendedor']), query({ busca: '43900000001' }), NOW))).toEqual([])
  })

  it('ordem Nome e ordem Última compra (mais antiga, "Sem registro" no fim)', async () => {
    const byName = await listPortfolio(companyCtx(['vendedor']), query({ ordem: 'nome' }), NOW)
    expect(names(byName)[0]).toBe('Ativo antigo')
    const byPurchase = await listPortfolio(companyCtx(['vendedor']), query({ ordem: 'ultima_compra' }), NOW)
    expect(names(byPurchase)).toEqual(['Inativo antigo', 'Inativo', 'Em risco antigo', 'Em risco novo', 'Ativo antigo', 'Ativo recente', 'Sem compra A', 'Sem compra B'])
  })
})

describe('GET /api/{slug}/clients/portfolio', () => {
  const params = { params: Promise.resolve({ slug: 'acme' }) }

  // A rota chama `listPortfolio` sem `now` e usa o relógio real; a régua 6/12 meses da fixture é
  // ancorada em NOW, então o relógio do teste precisa estar na mesma data (senão "Em risco antigo"
  // cruza os 12 meses conforme o calendário avança).
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(NOW)
  })
  afterEach(() => vi.useRealTimers())

  it('404 para slug inexistente/sem acesso, 403 sem "Ver a Minha carteira", 400 com consulta inválida e 200', async () => {
    const req = new NextRequest('http://x/api/acme/clients/portfolio?compras=em_risco,inativo')
    mocks.requireCompany.mockRejectedValueOnce(new AuthorizationError(404))
    expect((await portfolioRoute(req, params)).status).toBe(404)
    // Sem cargo: sem a permissão.
    mocks.requireCompany.mockResolvedValueOnce(companyCtx([]))
    expect((await portfolioRoute(req, params)).status).toBe(403)
    mocks.requireCompany.mockResolvedValueOnce(companyCtx(['vendedor']))
    expect((await portfolioRoute(new NextRequest('http://x/api/acme/clients/portfolio?ordem=valor'), params)).status).toBe(400)
    mocks.requireCompany.mockResolvedValueOnce(companyCtx(['vendedor']))
    const res = await portfolioRoute(req, params)
    expect(res.status).toBe(200)
    expect(names((await res.json()).data)[0]).toBe('Em risco antigo')
  })
})

/** Tarefa aberta (issue #89) de um cliente, com o responsável. */
const task = (clientN: number, prazo: string, responsavelId: string = USER, extra: Record<string, unknown> = {}) => ({
  _id: new Types.ObjectId(),
  companyId: IDS.companyA,
  filialId: new Types.ObjectId(IDS.branch1),
  clientId: id(clientN),
  responsavelId: new Types.ObjectId(responsavelId),
  status: 'aberta',
  prazo,
  ...extra,
})

describe('Tarefas e Agenda na Minha carteira (issue #89)', () => {
  it('cliente com tarefa atrasada (prazo ontem) sobe para o topo da ordem Prioridade e vem com "Tarefa atrasada"', async () => {
    mocks.tasks = [task(3, '2026-10-20')]
    const result = await listPortfolio(companyCtx(['vendedor']), query(), NOW)
    expect(names(result)[0]).toBe('Sem compra B')
    expect(names(result)).toHaveLength(8)
    expect(result.items[0]!.proximoPasso).toEqual({ compromisso: null, tarefasAbertas: 1, tarefaAtrasada: true })
  })

  it('tarefa com prazo hoje não é atrasada: a ordem continua pela situação de compra', async () => {
    mocks.tasks = [task(3, '2026-10-21')]
    const result = await listPortfolio(companyCtx(['vendedor']), query(), NOW)
    expect(names(result)[0]).toBe('Em risco antigo')
    expect(result.items.find((item) => item.razaoSocial === 'Sem compra B')!.proximoPasso).toEqual({ compromisso: null, tarefasAbertas: 1, tarefaAtrasada: false })
  })

  it('filtro Alerta "Com tarefa atrasada" mostra só esses clientes; sem nada agendado o próximo passo vem vazio', async () => {
    mocks.tasks = [task(1, '2026-10-01'), task(6, '2026-11-01')]
    const result = await listPortfolio(companyCtx(['vendedor']), query({ alerta: ['tarefa_atrasada'] }), NOW)
    expect(names(result)).toEqual(['Ativo recente'])
    const all = await listPortfolio(companyCtx(['vendedor']), query(), NOW)
    expect(all.items.find((item) => item.razaoSocial === 'Inativo')!.proximoPasso).toEqual({ compromisso: null, tarefasAbertas: 0, tarefaAtrasada: false })
  })

  it('na visão "Minha", a tarefa atrasada de outro responsável não conta', async () => {
    mocks.tasks = [task(3, '2026-10-01', SELLER)]
    const result = await listPortfolio(companyCtx(['vendedor']), query(), NOW)
    expect(names(result)[0]).toBe('Em risco antigo')
    expect(result.items.find((item) => item.razaoSocial === 'Sem compra B')!.proximoPasso!.tarefasAbertas).toBe(0)
  })

  it('próximo compromisso futuro do cliente aparece no próximo passo (o passado não)', async () => {
    const base = { companyId: IDS.companyA, filialId: new Types.ObjectId(IDS.branch1), clientId: id(1), responsavelId: new Types.ObjectId(USER), status: 'agendado' }
    mocks.appointments = [
      { ...base, _id: new Types.ObjectId(), tipo: 'ligacao', data: '2026-10-20', inicio: '10:00', inicioEm: new Date('2026-10-20T13:00:00Z'), fimEm: new Date('2026-10-20T14:00:00Z') },
      { ...base, _id: new Types.ObjectId(), tipo: 'reuniao', data: '2026-10-23', inicio: '14:00', inicioEm: new Date('2026-10-23T17:00:00Z'), fimEm: new Date('2026-10-23T18:00:00Z') },
    ]
    const result = await listPortfolio(companyCtx(['vendedor']), query(), NOW)
    expect(result.items.find((item) => item.razaoSocial === 'Ativo recente')!.proximoPasso!.compromisso).toEqual({ tipoNome: 'Reunião', cor: 'azul', data: '2026-10-23', inicio: '14:00' })
  })
})

describe('movimentação da carteira na Minha carteira (issue #88)', () => {
  const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000)

  it('selo "Volta ao Bolsão em {n} dias", filtro "Perto de voltar ao Bolsão" e a contagem da faixa', async () => {
    mocks.clients = [client(1, 'Perto', USER, null, { carteiraContatoEm: daysAgo(75) }), client(2, 'Longe', USER, null, { carteiraContatoEm: daysAgo(10) })]
    const all = await listPortfolio(companyCtx(['vendedor']), query(), NOW)
    expect(all.pertoDoBolsao).toBe(1)
    expect(all.devolucaoAtiva).toBe(true)
    expect(all.items.find((item) => item.razaoSocial === 'Perto')?.voltaAoBolsaoEm).toBe(15)
    expect(all.items.find((item) => item.razaoSocial === 'Longe')?.voltaAoBolsaoEm).toBeNull()
    const near = await listPortfolio(companyCtx(['vendedor']), query({ alerta: ['perto_bolsao'] }), NOW)
    expect(near.items.map((item) => item.razaoSocial)).toEqual(['Perto'])
  })

  it('selo "Provisório: {nome} até dd/mm" com a cobertura ativa do dono; desligada, nada de devolução', async () => {
    mocks.returnSettings = { ativa: false, diasSemContato: 90, diasAviso: 15 }
    mocks.clients = [client(1, 'Coberto', USER, null, { carteiraContatoEm: daysAgo(80) })]
    mocks.coverages = [{ companyId: IDS.companyA, titularId: new Types.ObjectId(USER), provisorioId: new Types.ObjectId(SELLER), inicio: '2026-10-01', fim: '2026-10-30', encerradaEm: null }]
    const result = await listPortfolio(companyCtx(['vendedor']), query(), NOW)
    expect(result.items[0]).toMatchObject({ cobertura: { provisorioId: SELLER, provisorioNome: 'Ana', fim: '2026-10-30' }, voltaAoBolsaoEm: null })
    expect(result.pertoDoBolsao).toBe(0)
  })

  it('Prioridade desempata pelo contato mais antigo', async () => {
    mocks.clients = [client(1, 'Sem compra recente', USER, null, { carteiraContatoEm: daysAgo(5) }), client(2, 'Sem compra antigo', USER, null, { carteiraContatoEm: daysAgo(50) })]
    const result = await listPortfolio(companyCtx(['vendedor']), query(), NOW)
    expect(result.items.map((item) => item.razaoSocial)).toEqual(['Sem compra antigo', 'Sem compra recente'])
  })
})

describe('Importância do cliente na Minha carteira (issue #87)', () => {
  const imp = (nivel: string, faturamento12m: number) => ({ importancia: { nivel, ordem: { alta: 1, media: 2, baixa: 3, sem_compra: 4 }[nivel], faturamento12m, calculadaEm: NOW } })

  beforeEach(() => {
    mocks.clients = [
      client(1, 'Ativo baixa', USER, monthsAgo(2), imp('baixa', 1_000)),
      client(2, 'Ativo alta', USER, monthsAgo(1), imp('alta', 90_000)),
      client(3, 'Risco media', USER, monthsAgo(8), imp('media', 5_000)),
      client(4, 'Risco alta', USER, monthsAgo(7), imp('alta', 40_000)),
      client(5, 'Inativo sem compra', USER, monthsAgo(20), imp('sem_compra', 0)),
      client(6, 'Ativo media', USER, monthsAgo(3), imp('media', 6_000)),
      client(7, 'Nunca comprou', USER, null),
    ]
  })

  it('Prioridade: Em risco primeiro (pela importância), depois Alta → Sem compra, com a compra mais antiga primeiro', async () => {
    const result = await listPortfolio(companyCtx(['vendedor']), query(), NOW)
    expect(names(result)).toEqual(['Risco alta', 'Risco media', 'Ativo alta', 'Ativo media', 'Ativo baixa', 'Inativo sem compra', 'Nunca comprou'])
    expect(result.items[0]!.importancia).toEqual({ nivel: 'alta', faturamento12m: 40_000 })
    // Cliente ainda sem cálculo: Sem compra, sem faturamento.
    expect(result.items.at(-1)!.importancia).toEqual({ nivel: 'sem_compra', faturamento12m: 0 })
  })

  it('tarefa atrasada no topo é configurável: desligada, a Prioridade ignora a tarefa', async () => {
    mocks.tasks = [task(7, '2026-10-20')]
    expect(names(await listPortfolio(companyCtx(['vendedor']), query(), NOW))[0]).toBe('Nunca comprou')
    mocks.importance = { ...mocks.importance, atrasadasPrimeiro: false }
    expect(names(await listPortfolio(companyCtx(['vendedor']), query(), NOW))[0]).toBe('Risco alta')
  })

  it('ordem "Faturamento em 12 meses": do maior para o menor, sem faturamento no fim', async () => {
    const result = await listPortfolio(companyCtx(['vendedor']), query({ ordem: 'faturamento' }), NOW)
    expect(names(result)).toEqual(['Ativo alta', 'Risco alta', 'Ativo media', 'Risco media', 'Ativo baixa', 'Inativo sem compra', 'Nunca comprou'])
  })

  it('filtro Importância com mais de uma opção; Sem compra inclui o cliente ainda sem cálculo', async () => {
    expect(names(await listPortfolio(companyCtx(['vendedor']), query({ importancia: ['alta', 'baixa'] }), NOW))).toEqual(['Risco alta', 'Ativo alta', 'Ativo baixa'])
    expect(names(await listPortfolio(companyCtx(['vendedor']), query({ importancia: ['sem_compra'] }), NOW))).toEqual(['Inativo sem compra', 'Nunca comprou'])
  })
})
