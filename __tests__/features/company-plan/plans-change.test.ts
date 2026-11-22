import { beforeEach, describe, expect, it, vi } from 'vitest'
import { memoryCollection } from '../../helpers/mongo-memory'
import type { PlanDto } from '@/features/plans/types'

const mocks = vi.hoisted(() => ({
  companies: null as unknown as ReturnType<typeof import('../../helpers/mongo-memory').memoryCollection>,
  recordAudit: vi.fn(),
  publish: vi.fn(async () => undefined),
}))

vi.mock('@/lib/db/models/Company', () => ({ get Company() { return mocks.companies } }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn() }) }))
vi.mock('@/features/company-plan/services/plan-events', () => ({ publishCompanyPlanChanged: mocks.publish }))

import { applyPlansChange } from '@/features/company-plan/services/plans-change'

const plan = (id: string, over: Partial<PlanDto> = {}): PlanDto => ({ id, nome: id, publico: '', precoMensal: 0, precoAnualMensal: 0, precoAnualTotal: 0, beneficios: [], destaque: false, padrao: false, ativo: true, ...over })
const actor = { userId: 'admin', authId: 'admin' }
const now = new Date('2026-11-22T12:00:00Z')
const old = new Date('2026-11-10T09:00:00Z')

beforeEach(() => {
  vi.clearAllMocks()
  mocks.companies = memoryCollection([
    { _id: 'c1', plano: { escolhidoId: null, cobranca: 'mensal', vigenteId: 'lua', desde: old, descontinuado: null } },
    { _id: 'c2' },
    { _id: 'c3', plano: { escolhidoId: 'terra', cobranca: 'anual', vigenteId: 'terra', desde: old, descontinuado: null } },
  ])
})

describe('mudanças dos planos nas empresas (ZC-12)', () => {
  it('mudar o padrão move todas as empresas que seguem o padrão (inclusive as sem plano) e reinicia o ciclo; plano escolhido não muda', async () => {
    await applyPlansChange([plan('lua', { padrao: true }), plan('terra')], [plan('lua'), plan('terra', { padrao: true })], actor, now)
    const byId = Object.fromEntries(mocks.companies.docs.map((doc) => [doc._id as string, doc.plano as Record<string, unknown>]))
    expect(byId.c1).toMatchObject({ escolhidoId: null, vigenteId: 'terra', desde: now })
    expect(byId.c2).toMatchObject({ escolhidoId: null, vigenteId: 'terra', desde: now })
    expect(byId.c3).toMatchObject({ escolhidoId: 'terra', desde: old })
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'PlanoEmpresa', acao: 'ATUALIZAR', companyId: 'c1' }))
    expect(mocks.publish).toHaveBeenCalledTimes(2)
  })

  it('plano escolhido excluído: a empresa guarda o retrato e o fim da vigência (anual = 1 ano desde a entrada)', async () => {
    await applyPlansChange([plan('lua', { padrao: true }), plan('terra')], [plan('lua', { padrao: true })], actor, now)
    const c3 = mocks.companies.docs.find((doc) => doc._id === 'c3')!.plano as { descontinuado: { plano: PlanDto; ate: Date } }
    expect(c3.descontinuado.plano.id).toBe('terra')
    expect(c3.descontinuado.ate.toISOString()).toBe('2027-11-10T09:00:00.000Z')
    expect(mocks.publish).toHaveBeenCalledWith('c3')
  })

  it('plano reativado: o aviso de descontinuado some', async () => {
    mocks.companies.docs[2]!.plano = { escolhidoId: 'terra', cobranca: 'mensal', vigenteId: 'terra', desde: old, descontinuado: { plano: plan('terra'), ate: new Date('2026-12-10T09:00:00Z') } }
    await applyPlansChange([plan('lua', { padrao: true }), plan('terra', { ativo: false })], [plan('lua', { padrao: true }), plan('terra')], actor, now)
    expect((mocks.companies.docs[2]!.plano as { descontinuado: unknown }).descontinuado).toBeNull()
  })

  it('sem mudança de padrão nem de situação, nada muda', async () => {
    await applyPlansChange([plan('lua', { padrao: true })], [plan('lua', { padrao: true, nome: 'Lua nova' })], actor, now)
    expect(mocks.recordAudit).not.toHaveBeenCalled()
    expect(mocks.publish).not.toHaveBeenCalled()
  })
})
