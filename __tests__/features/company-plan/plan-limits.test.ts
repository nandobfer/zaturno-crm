import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Types } from 'mongoose'
import type { PlanDto } from '@/features/plans/types'

type UsageDoc = { companyId: Types.ObjectId; feature: string; inicio: Date; fim: Date; total: number }

const mocks = vi.hoisted(() => ({
  plan: null as unknown,
  desde: new Date('2026-11-01T12:00:00Z'),
  users: vi.fn(async () => 0),
  clients: vi.fn(async () => 0),
  branches: vi.fn(async () => 0),
  usage: [] as Array<{ companyId: unknown; feature: string; inicio: Date; fim: Date; total: number }>,
  publish: vi.fn(async () => undefined),
  seats: vi.fn(async () => 0),
  instances: vi.fn(async (_filter?: unknown, _options?: unknown) => 0),
  payments: vi.fn(async () => ({ disponivel: true, gateway: 'abacatepay', modo: 'teste' })),
}))

const sameKey = (doc: UsageDoc, filter: { companyId: Types.ObjectId; feature: string; inicio: Date }) =>
  String(doc.companyId) === String(filter.companyId) && doc.feature === filter.feature && doc.inicio.getTime() === filter.inicio.getTime()

vi.mock('@/lib/db/models/WhatsAppWebInstance', () => ({ WhatsAppWebInstance: { countDocuments: mocks.instances } }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn() }) }))
vi.mock('@/lib/db/models/User', () => ({ User: { countDocuments: mocks.users } }))
vi.mock('@/lib/db/models/Client', () => ({ Client: { countDocuments: mocks.clients } }))
vi.mock('@/lib/db/models/Branch', () => ({ Branch: { countDocuments: mocks.branches } }))
vi.mock('@/lib/db/models/WhatsAppNumber', () => ({ WhatsAppNumber: { countDocuments: vi.fn(async () => 0) } }))
vi.mock('@/features/company-plan/services/plan-events', () => ({ publishPlanUsageUpdated: mocks.publish }))
vi.mock('@/features/company-plan/services/company-plan-service', () => ({
  getCompanyPlanContext: async () => ({
    catalog: { planos: [], limiares: { alerta: 80, critico: 95 }, version: 1 },
    resolved: { plano: mocks.plan, escolhidoId: null, cobranca: 'mensal', desde: mocks.desde, descontinuadoAte: null, correction: null },
  }),
}))
// Contador com o índice único (companyId, feature, inicio): upsert que não casa com o saldo vira E11000.
vi.mock('@/lib/db/models/CompanyPlanUsage', () => ({
  CompanyPlanUsage: {
    findOne: (filter: { companyId: Types.ObjectId; feature: string; inicio: Date }) => ({
      select: () => ({ lean: async () => (mocks.usage as UsageDoc[]).find((doc) => sameKey(doc, filter)) ?? null }),
    }),
    findOneAndUpdate: async (filter: { companyId: Types.ObjectId; feature: string; inicio: Date; total?: { $lte: number } }, update: { $inc: { total: number }; $setOnInsert: { fim: Date } }) => {
      const doc = (mocks.usage as UsageDoc[]).find((item) => sameKey(item, filter))
      if (doc) {
        if (filter.total && doc.total > filter.total.$lte) throw Object.assign(new Error('E11000'), { code: 11000 })
        doc.total += update.$inc.total
        return doc
      }
      const created = { companyId: filter.companyId, feature: filter.feature, inicio: filter.inicio, fim: update.$setOnInsert.fim, total: update.$inc.total }
      mocks.usage.push(created)
      return created
    },
    updateOne: async (filter: { companyId: Types.ObjectId; feature: string; inicio: Date }, update: { $inc: { total: number } }) => {
      const doc = (mocks.usage as UsageDoc[]).find((item) => sameKey(item, filter))
      if (doc) doc.total += update.$inc.total
    },
  },
}))
vi.mock('@/features/plans/services/plans-service', () => ({ toPublicPlan: (plan: PlanDto) => plan }))
vi.mock('@/features/billing/services/extra-seats', () => ({ activeExtraSeats: mocks.seats }))
vi.mock('@/lib/payments/resolve', () => ({ getPaymentsAvailability: mocks.payments }))
vi.mock('@/features/whatsapp/costs/spend-status', () => ({ spendCycleUsage: vi.fn(async () => 12.5) }))

import { assertCanAdd, assertQuotaAvailable, consumeQuota, getCompanyPlanOverview, getTotalFeatureUsage, PlanLimitError } from '@/features/company-plan/services/plan-limits'

const COMPANY = new Types.ObjectId().toString()
const lua = (beneficios: PlanDto['beneficios']): PlanDto => ({ id: 'lua', nome: 'Lua', publico: '', precoMensal: 0, precoAnualMensal: 0, precoAnualTotal: 0, beneficios, destaque: false, padrao: true, ativo: true })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.usage.length = 0
  mocks.users.mockResolvedValue(0)
  mocks.clients.mockResolvedValue(0)
  mocks.branches.mockResolvedValue(0)
  mocks.seats.mockResolvedValue(0)
  mocks.instances.mockResolvedValue(0)
  mocks.payments.mockResolvedValue({ disponivel: true, gateway: 'abacatepay', modo: 'teste' })
  mocks.plan = lua([
    { rotulo: '2 usuários', feature: 'usuarios', valor: 2 },
    { rotulo: '10 clientes', feature: 'clientes', valor: 10 },
    { rotulo: 'Sem filiais', feature: 'filiais', valor: 0 },
    { rotulo: '3 cotações', feature: 'cotacoes_mes', valor: 3 },
    { rotulo: '5 por mês', feature: 'agente_conversas_mes', valor: 5 },
    { rotulo: '1 por dia', feature: 'agente_conversas_dia', valor: 1 },
    { rotulo: 'Destinatários ilimitados', feature: 'destinatarios_mes', valor: null },
  ])
})

describe('limites de total (usuários, clientes, filiais)', () => {
  it('bloqueia em 100% com o texto do plano; antes disso, passa', async () => {
    mocks.clients.mockResolvedValue(9)
    await expect(assertCanAdd(COMPANY, 'clientes')).resolves.toBeUndefined()
    mocks.clients.mockResolvedValue(10)
    const error = await assertCanAdd(COMPANY, 'clientes').catch((err: unknown) => err)
    expect(error).toBeInstanceOf(PlanLimitError)
    expect(error).toMatchObject({ status: 409, code: 'PLAN_LIMIT_REACHED', message: 'Seu plano Lua permite 10 clientes cadastrados. Para continuar, melhore o seu plano.' })
  })

  it('lote inteiro bloqueado quando passa do saldo, com "precisa de {n}, e restam {saldo}"', async () => {
    mocks.clients.mockResolvedValue(7)
    await expect(assertCanAdd(COMPANY, 'clientes', 5, { batch: true })).rejects.toMatchObject({
      message: 'Seu plano Lua permite 10 clientes cadastrados. Para continuar, melhore o seu plano. Esta operação precisa de 5, e restam 3.',
      details: expect.objectContaining({ necessario: 5, saldo: 3, lote: true }),
    })
  })

  it('valor 0 deixa o recurso indisponível; feature não declarada fica sem limite', async () => {
    await expect(assertCanAdd(COMPANY, 'filiais')).rejects.toBeInstanceOf(PlanLimitError)
    mocks.plan = lua([{ rotulo: '10 clientes', feature: 'clientes', valor: 10 }])
    mocks.branches.mockResolvedValue(500)
    await expect(assertCanAdd(COMPANY, 'filiais')).resolves.toBeUndefined()
  })

  it('usuários contam pelo vínculo com a empresa (ativos e inativos); filiais, só as ativas', async () => {
    mocks.users.mockResolvedValue(1)
    await assertCanAdd(COMPANY, 'usuarios')
    expect(mocks.users).toHaveBeenCalledWith({ 'atribuicao.extra.empresas.companyId': COMPANY })
    mocks.plan = lua([{ rotulo: '3 filiais', feature: 'filiais', valor: 3 }])
    await assertCanAdd(COMPANY, 'filiais')
    expect(mocks.branches).toHaveBeenCalledWith(expect.objectContaining({ ativa: true }))
  })
})

describe('instâncias de WhatsApp Web (ZC-47)', () => {
  it('contadas ao vivo (ativas e não removidas): o teto bloqueia criar/reativar; indicador e guarda usam a mesma contagem', async () => {
    mocks.plan = lua([{ rotulo: '1 instância', feature: 'instancias_whatsapp_web', valor: 1 }])
    mocks.instances.mockResolvedValue(0)
    await expect(assertCanAdd(COMPANY, 'instancias_whatsapp_web')).resolves.toBeUndefined()
    expect(mocks.instances.mock.calls[0]![0]).toEqual({ companyId: new Types.ObjectId(COMPANY), ativo: true, removidaEm: null })
    mocks.instances.mockResolvedValue(1)
    await expect(assertCanAdd(COMPANY, 'instancias_whatsapp_web')).rejects.toMatchObject({ status: 409, code: 'PLAN_LIMIT_REACHED' })
    expect((await getTotalFeatureUsage(COMPANY, 'instancias_whatsapp_web')).item).toMatchObject({ limite: 1, usado: 1 })
  })

  it('plano sem a feature não limita', async () => {
    mocks.instances.mockResolvedValue(40)
    await expect(assertCanAdd(COMPANY, 'instancias_whatsapp_web')).resolves.toBeUndefined()
    expect((await getTotalFeatureUsage(COMPANY, 'instancias_whatsapp_web')).item).toMatchObject({ limite: null, usado: 40 })
  })
})

describe('vagas adicionais no limite de usuários (ZC-23)', () => {
  it('usuários = incluídos no plano + vagas ativas; as vagas liberam o que o plano sozinho bloquearia', async () => {
    mocks.users.mockResolvedValue(2)
    await expect(assertCanAdd(COMPANY, 'usuarios')).rejects.toBeInstanceOf(PlanLimitError)
    mocks.seats.mockResolvedValue(3)
    await expect(assertCanAdd(COMPANY, 'usuarios', 3)).resolves.toBeUndefined()
    await expect(assertCanAdd(COMPANY, 'usuarios', 4, { batch: true })).rejects.toMatchObject({ details: expect.objectContaining({ limite: 5, saldo: 3 }) })
    const overview = await getCompanyPlanOverview(COMPANY)
    expect(overview.uso.find((item) => item.feature === 'usuarios')?.limite).toBe(5)
    expect(overview).toMatchObject({ usuariosIncluidos: 2, vagasAtivas: 3 })
    expect((await getTotalFeatureUsage(COMPANY, 'usuarios')).item.limite).toBe(5)
  })

  it('ilimitado continua ilimitado; as vagas não entram em outras features', async () => {
    mocks.seats.mockResolvedValue(10)
    mocks.plan = lua([{ rotulo: 'Usuários ilimitados', feature: 'usuarios', valor: null }, { rotulo: '10 clientes', feature: 'clientes', valor: 10 }])
    mocks.users.mockResolvedValue(1000)
    await expect(assertCanAdd(COMPANY, 'usuarios')).resolves.toBeUndefined()
    mocks.clients.mockResolvedValue(10)
    await expect(assertCanAdd(COMPANY, 'clientes')).rejects.toMatchObject({ details: expect.objectContaining({ limite: 10 }) })
  })

  it('details.vagas: só em usuários, com preço de vaga no plano e pagamento disponível', async () => {
    mocks.users.mockResolvedValue(2)
    const semVaga = await assertCanAdd(COMPANY, 'usuarios').catch((err: unknown) => err)
    expect(semVaga).toMatchObject({ details: expect.objectContaining({ vagas: false }) })
    mocks.plan = lua([{ rotulo: '2 usuários', feature: 'usuarios', valor: 2 }, { rotulo: 'Vaga R$ 20', feature: 'vaga_adicional', valor: 20 }])
    const comVaga = await assertCanAdd(COMPANY, 'usuarios').catch((err: unknown) => err)
    expect(comVaga).toMatchObject({ details: expect.objectContaining({ vagas: true }) })
    mocks.payments.mockResolvedValue({ disponivel: false, gateway: null, modo: 'teste' })
    const semPagamento = await assertCanAdd(COMPANY, 'usuarios').catch((err: unknown) => err)
    expect(semPagamento).toMatchObject({ details: expect.objectContaining({ vagas: false }) })
  })
})

describe('indicador de filiais em Cadastros › Empresa (ZC-17)', () => {
  it('usa a MESMA contagem da guarda (só filiais ativas) e o mesmo limite: o indicador cheio é o bloqueio', async () => {
    mocks.plan = lua([{ rotulo: '2 filiais', feature: 'filiais', valor: 2 }])
    mocks.branches.mockResolvedValue(2)
    const usage = await getTotalFeatureUsage(COMPANY, 'filiais')
    expect(usage).toEqual({ item: { feature: 'filiais', label: expect.any(String), limite: 2, usado: 2, janela: null }, limiares: { alerta: 80, critico: 95 } })
    expect(mocks.branches).toHaveBeenCalledWith({ companyId: new Types.ObjectId(COMPANY), ativa: true })
    await expect(assertCanAdd(COMPANY, 'filiais')).rejects.toBeInstanceOf(PlanLimitError)
  })

  it('sem limite declarado: limite nulo (Ilimitado)', async () => {
    mocks.plan = lua([])
    mocks.branches.mockResolvedValue(4)
    expect((await getTotalFeatureUsage(COMPANY, 'filiais')).item).toMatchObject({ limite: null, usado: 4 })
  })
})

describe('limites por período (contador atômico)', () => {
  it('cotações por mês: consome até o limite e bloqueia a próxima', async () => {
    for (let i = 0; i < 3; i++) await consumeQuota(COMPANY, [{ feature: 'cotacoes_mes', n: 1 }])
    await expect(consumeQuota(COMPANY, [{ feature: 'cotacoes_mes', n: 1 }])).rejects.toMatchObject({ code: 'PLAN_LIMIT_REACHED' })
    expect(mocks.usage.find((doc) => doc.feature === 'cotacoes_mes')?.total).toBe(3)
    expect(mocks.publish).toHaveBeenCalledWith(COMPANY, 'cotacoes_mes')
  })

  it('Agente Vendedor: o limite do dia e o do mês agem juntos (vale o que bater primeiro) e nada fica reservado na recusa', async () => {
    const items = [
      { feature: 'agente_conversas_mes' as const, n: 1 },
      { feature: 'agente_conversas_dia' as const, n: 1 },
    ]
    const now = new Date('2026-11-05T13:00:00Z')
    await consumeQuota(COMPANY, items, { now })
    await expect(consumeQuota(COMPANY, items, { now })).rejects.toMatchObject({ limit: expect.objectContaining({ feature: 'agente_conversas_dia' }) })
    // O mês foi devolvido: continua 1.
    expect(mocks.usage.find((doc) => doc.feature === 'agente_conversas_mes')?.total).toBe(1)
    // Janela de 24 h seguinte (a partir do horário de entrada, 12:00 UTC): libera.
    await expect(consumeQuota(COMPANY, items, { now: new Date('2026-11-06T12:30:00Z') })).resolves.toMatchObject({ items: expect.any(Array) })
  })

  it('"Ilimitado" não limita, mas o consumo é contado para o Meu plano', async () => {
    await consumeQuota(COMPANY, [{ feature: 'destinatarios_mes', n: 5000 }])
    expect(mocks.usage.find((doc) => doc.feature === 'destinatarios_mes')?.total).toBe(5000)
  })

  it('conferir sem consumir (aprovar campanha): bloqueia quando o público passa do saldo', async () => {
    mocks.plan = lua([{ rotulo: '100 destinatários', feature: 'destinatarios_mes', valor: 100 }])
    await expect(assertQuotaAvailable(COMPANY, [{ feature: 'destinatarios_mes', n: 101 }], { batch: true })).rejects.toMatchObject({ details: expect.objectContaining({ necessario: 101, saldo: 100 }) })
    expect(mocks.usage).toHaveLength(0)
  })

  it('trocar de plano (nova entrada) zera o consumo: as janelas passam a começar na nova data', async () => {
    for (let i = 0; i < 3; i++) await consumeQuota(COMPANY, [{ feature: 'cotacoes_mes', n: 1 }])
    mocks.desde = new Date('2026-11-20T12:00:00Z')
    await expect(consumeQuota(COMPANY, [{ feature: 'cotacoes_mes', n: 1 }], { now: new Date('2026-11-21T00:00:00Z') })).resolves.toBeTruthy()
    mocks.desde = new Date('2026-11-01T12:00:00Z')
  })
})

describe('Meu plano', () => {
  it('mostra as features numéricas, com limite, uso e janela (não declarada = sem limite)', async () => {
    mocks.clients.mockResolvedValue(4)
    await consumeQuota(COMPANY, [{ feature: 'cotacoes_mes', n: 2 }], { now: new Date('2026-11-10T00:00:00Z') })
    const overview = await getCompanyPlanOverview(COMPANY, new Date('2026-11-10T00:00:00Z'))
    expect(overview.uso.map((item) => item.feature)).toEqual(['usuarios', 'clientes', 'filiais', 'numeros_whatsapp', 'instancias_whatsapp_web', 'cotacoes_mes', 'campanhas_mes', 'destinatarios_mes', 'agente_conversas_mes', 'agente_conversas_dia', 'gasto_whatsapp_mes', 'garimpeiro_empresas_dia', 'garimpeiro_empresas_semana', 'garimpeiro_empresas_mes', 'garimpeiro_execucoes_dia', 'garimpeiro_execucoes_semana', 'garimpeiro_execucoes_mes'])
    // ZC-50: a janela semanal é de 7 dias desde a entrada no plano.
    expect(overview.uso.find((item) => item.feature === 'garimpeiro_execucoes_semana')).toMatchObject({ janela: { inicio: '2026-11-08T12:00:00.000Z', fim: '2026-11-15T12:00:00.000Z' } })
    // ZC-45: o gasto com WhatsApp entra no Meu plano com o consumo do ciclo em R$ (sem limite declarado = ilimitado).
    expect(overview.uso.find((item) => item.feature === 'gasto_whatsapp_mes')).toMatchObject({ limite: null, usado: 12.5, janela: { inicio: '2026-11-01T12:00:00.000Z' } })
    expect(overview.uso.find((item) => item.feature === 'clientes')).toMatchObject({ limite: 10, usado: 4, janela: null })
    expect(overview.uso.find((item) => item.feature === 'cotacoes_mes')).toMatchObject({ limite: 3, usado: 2 })
    expect(overview.uso.find((item) => item.feature === 'campanhas_mes')).toMatchObject({ limite: null, usado: 0 })
    // ZC-47: plano sem a feature de instâncias de WhatsApp Web = sem limite (não bloqueia), contadas ao vivo.
    expect(overview.uso.find((item) => item.feature === 'instancias_whatsapp_web')).toMatchObject({ limite: null, usado: 0, janela: null })
    expect(overview.ciclo).toEqual({ inicio: '2026-11-01T12:00:00.000Z', fim: '2026-12-01T12:00:00.000Z' })
  })
})

describe('limites do Agente Garimpeiro (ZC-50)', () => {
  it('execuções por dia, semana e mês consomem juntas; a primeira em 100% bloqueia e devolve as já reservadas', async () => {
    mocks.plan = lua([
      { rotulo: '5/dia', feature: 'garimpeiro_execucoes_dia', valor: 5 },
      { rotulo: '2/semana', feature: 'garimpeiro_execucoes_semana', valor: 2 },
      { rotulo: 'Ilimitado/mês', feature: 'garimpeiro_execucoes_mes', valor: null },
    ])
    const items = [
      { feature: 'garimpeiro_execucoes_dia' as const, n: 1 },
      { feature: 'garimpeiro_execucoes_semana' as const, n: 1 },
      { feature: 'garimpeiro_execucoes_mes' as const, n: 1 },
    ]
    // Dois dias diferentes na mesma semana.
    await consumeQuota(COMPANY, items, { now: new Date('2026-11-02T13:00:00Z') })
    await consumeQuota(COMPANY, items, { now: new Date('2026-11-04T13:00:00Z') })
    await expect(consumeQuota(COMPANY, items, { now: new Date('2026-11-06T13:00:00Z') })).rejects.toMatchObject({ code: 'PLAN_LIMIT_REACHED', details: expect.objectContaining({ feature: 'garimpeiro_execucoes_semana' }) })
    // O diário reservado no turno recusado foi devolvido.
    const diaRecusado = mocks.usage.find((doc) => doc.feature === 'garimpeiro_execucoes_dia' && doc.inicio.toISOString() === '2026-11-06T12:00:00.000Z')
    expect(diaRecusado?.total ?? 0).toBe(0)
    // A semana vira 7 dias depois da entrada: volta a ter saldo.
    await expect(consumeQuota(COMPANY, items, { now: new Date('2026-11-08T12:00:00Z') })).resolves.toMatchObject({ items: expect.any(Array) })
  })
})
