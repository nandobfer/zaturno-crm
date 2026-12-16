import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { memoryCollection } from '../../helpers/mongo-memory'
import type { PlanDto } from '@/features/plans/types'

const COMPANY = '65a000000000000000000001'
const mocks = vi.hoisted(() => ({
  companies: null as unknown as ReturnType<typeof import('../../helpers/mongo-memory').memoryCollection>,
  planos: [] as unknown[],
  recordAudit: vi.fn(),
  publish: vi.fn(async () => undefined),
  subscription: null as unknown,
}))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/Company', () => ({ get Company() { return mocks.companies } }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn() }) }))
vi.mock('@/features/company-plan/services/plan-events', () => ({ publishCompanyPlanChanged: mocks.publish }))
vi.mock('@/features/whatsapp/costs/spend-status', () => ({ spendCycleUsage: vi.fn(async () => 0) }))
vi.mock('@/lib/db/models/BillingSubscription', () => ({
  BillingSubscription: { findOne: () => ({ select: () => ({ lean: async () => mocks.subscription }) }) },
}))
vi.mock('@/features/plans/services/plans-service', () => ({
  loadPlansCatalog: async () => ({ planos: mocks.planos, limiares: { alerta: 80, critico: 95 }, version: 3 }),
  toPublicPlan: (plan: PlanDto) => {
    const rest: Partial<PlanDto> = { ...plan }
    delete rest.ativo
    delete rest.padrao
    return rest
  },
}))

import { getCompanyPlanAdmin, getCompanyPlanCatalog, getCompanyPlanContext, initialCompanyPlan, setCompanyPlan } from '@/features/company-plan/services/company-plan-service'

const plan = (id: string, over: Partial<PlanDto> = {}): PlanDto => ({ id, nome: id[0]!.toUpperCase() + id.slice(1), publico: '', precoMensal: 0, precoAnualMensal: 0, precoAnualTotal: 0, beneficios: [], destaque: false, padrao: false, ativo: true, ...over })
const actor = { userId: 'admin', authId: 'admin' }
const now = new Date('2026-11-22T12:00:00Z')

beforeEach(() => {
  vi.clearAllMocks()
  mocks.planos = [plan('lua', { padrao: true }), plan('terra'), plan('velho', { ativo: false })]
  mocks.companies = memoryCollection([{ _id: COMPANY }])
  mocks.subscription = null
})

describe('sobreposição da administração (ZC-23, D17)', () => {
  it('toda troca manual grava a sobreposição (inclusive voltar ao padrão) e o card mostra a cobrança da assinatura', async () => {
    mocks.subscription = { planoNome: 'Terra', ciclo: 'anual' }
    const before = await getCompanyPlanAdmin(COMPANY)
    expect(before).toMatchObject({ sobreposto: false, assinatura: { planoNome: 'Terra', ciclo: 'anual' } })
    await setCompanyPlan(COMPANY, { planoId: 'terra', cobranca: 'mensal' }, actor, now)
    expect(mocks.companies.docs[0]!.planoSobreposto).toBe(true)
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'PlanoEmpresa', depois: expect.objectContaining({ sobreposto: true }) }))
    const result = await setCompanyPlan(COMPANY, { planoId: null, cobranca: 'mensal' }, actor, now)
    expect(result.sobreposto).toBe(true)
  })
})

describe('plano da empresa (ZC-12)', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('empresa nova segue o padrão desde a criação', async () => {
    expect(await initialCompanyPlan(now)).toEqual({ escolhidoId: null, cobranca: 'mensal', vigenteId: 'lua', desde: now, descontinuado: null })
  })

  it('empresa anterior à regra passa a seguir o padrão na primeira leitura (gravado e auditado como sistema)', async () => {
    const { resolved } = await getCompanyPlanContext(COMPANY, now)
    expect(resolved.plano?.id).toBe('lua')
    expect(mocks.companies.docs[0]!.plano).toMatchObject({ escolhidoId: null, vigenteId: 'lua', desde: now })
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'PlanoEmpresa', userId: 'system' }))
  })

  it('empresa inexistente → 404', async () => {
    await expect(getCompanyPlanContext('65a0000000000000000000ff', now)).rejects.toMatchObject({ status: 404 })
    await expect(setCompanyPlan('nao-e-id', { planoId: null, cobranca: 'mensal' }, actor, now)).rejects.toMatchObject({ status: 404 })
  })

  it('a plataforma escolhe plano específico e cobrança: reinicia o ciclo, audita e avisa em tempo real', async () => {
    await getCompanyPlanContext(COMPANY, new Date('2026-11-01T00:00:00Z'))
    vi.clearAllMocks()
    const result = await setCompanyPlan(COMPANY, { planoId: 'terra', cobranca: 'anual' }, actor, now)
    expect(result).toMatchObject({ escolhidoId: 'terra', cobranca: 'anual', vigente: { id: 'terra' }, desde: now.toISOString() })
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'PlanoEmpresa', userId: 'admin', antes: { plano: expect.objectContaining({ vigenteId: 'lua' }) } }))
    expect(mocks.publish).toHaveBeenCalledWith(COMPANY)
  })

  it('voltar a seguir o padrão é sempre mensal; plano inativo ou inexistente é recusado; o mesmo plano é recusado', async () => {
    await setCompanyPlan(COMPANY, { planoId: 'terra', cobranca: 'anual' }, actor, now)
    expect((await setCompanyPlan(COMPANY, { planoId: null, cobranca: 'mensal' }, actor, now)).cobranca).toBe('mensal')
    await expect(setCompanyPlan(COMPANY, { planoId: 'velho', cobranca: 'mensal' }, actor, now)).rejects.toMatchObject({ status: 400, code: 'INVALID_PLAN' })
    await expect(setCompanyPlan(COMPANY, { planoId: null, cobranca: 'mensal' }, actor, now)).rejects.toMatchObject({ code: 'PLAN_UNCHANGED' })
  })

  it('página de planos do app: os ativos e o atual, mesmo descontinuado', async () => {
    // O catálogo lê o relógio do sistema: sem fixar a data, o teste quebra assim que o prazo fixo de `ate` passa.
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(now)
    mocks.companies = memoryCollection([
      { _id: COMPANY, plano: { escolhidoId: 'velho', cobranca: 'mensal', vigenteId: 'velho', desde: new Date('2026-11-15T00:00:00Z'), descontinuado: { plano: plan('velho', { ativo: false }), ate: new Date('2026-12-15T00:00:00Z') } } },
    ])
    const catalog = await getCompanyPlanCatalog(COMPANY)
    expect(catalog.atualId).toBe('velho')
    expect(catalog.planos.map((item) => item.id)).toEqual(['lua', 'terra', 'velho'])
    const admin = await getCompanyPlanAdmin(COMPANY)
    expect(admin.descontinuadoAte).toBe('2026-12-15T00:00:00.000Z')
    expect(admin.opcoes.find((item) => item.id === 'velho')).toMatchObject({ ativo: false })
  })
})
