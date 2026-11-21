import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ doc: vi.fn(), updateOne: vi.fn(), recordAudit: vi.fn(), publish: vi.fn() }))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/PlatformPlans', () => ({
  PLATFORM_PLANS_ID: 'global',
  PlatformPlans: { findById: () => ({ lean: () => mocks.doc() }), updateOne: mocks.updateOne },
}))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/pusher/channels', () => ({ publishToChannels: mocks.publish }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn() }) }))

import { plansListSchema, planSchema } from '@/features/plans/schemas'
import { getPublicPlans, updatePlans } from '@/features/plans/services/plans-service'
import { emptyPlan, reorderPlans, upsertPlan } from '@/features/plans/utils/plan-list'
import { formatPlanPrice, planPeriodSuffix } from '@/features/plans/utils/format-price'

const plan = (id: string, over: Record<string, unknown> = {}) => ({ id, nome: `Plano ${id}`, publico: '', preco: 100, periodo: 'mensal' as const, beneficios: ['Atendimento'], destaque: false, ativo: true, ...over })
const actor = { userId: 'u1', authId: 'u1' }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.doc.mockResolvedValue({ _id: 'global', version: 2, planos: [plan('a'), plan('b', { ativo: false })] })
  mocks.updateOne.mockResolvedValue({ matchedCount: 1, modifiedCount: 1, upsertedCount: 0 })
})

describe('regras dos planos', () => {
  it('lista: ao menos um plano, sem limite, e no máximo um com o selo "Mais escolhido"', () => {
    expect(plansListSchema.safeParse([]).success).toBe(false)
    expect(plansListSchema.safeParse(Array.from({ length: 12 }, (_, i) => plan(String(i)))).success).toBe(true)
    const twoFeatured = plansListSchema.safeParse([plan('a', { destaque: true }), plan('b', { destaque: true })])
    expect(twoFeatured.success).toBe(false)
    expect(twoFeatured.error?.issues[0]?.message).toBe('Só um plano pode ter o selo "Mais escolhido"')
  })

  it('plano: nome, ao menos um benefício preenchido, preço não negativo com no máximo dois decimais', () => {
    expect(planSchema.safeParse(plan('a', { nome: ' ' })).success).toBe(false)
    expect(planSchema.safeParse(plan('a', { beneficios: [] })).success).toBe(false)
    expect(planSchema.safeParse(plan('a', { beneficios: [' '] })).success).toBe(false)
    expect(planSchema.safeParse(plan('a', { preco: -1 })).success).toBe(false)
    expect(planSchema.safeParse(plan('a', { preco: 10.555 })).success).toBe(false)
    expect(planSchema.safeParse(plan('a', { preco: 1234.56 })).success).toBe(true)
    expect(planSchema.safeParse(plan('a', { periodo: 'semanal' })).success).toBe(false)
  })

  it('formulário: marcar o selo tira dos outros; reordenar segue os ids; plano novo começa com um benefício vazio', () => {
    const list = [plan('a', { destaque: true }), plan('b')]
    expect(upsertPlan(list, plan('b', { destaque: true })).map((item) => item.destaque)).toEqual([false, true])
    expect(upsertPlan(list, plan('c')).map((item) => item.id)).toEqual(['a', 'b', 'c'])
    expect(reorderPlans(list, ['b', 'a']).map((item) => item.id)).toEqual(['b', 'a'])
    expect(emptyPlan('n')).toMatchObject({ id: 'n', beneficios: [''], ativo: true, destaque: false, periodo: 'mensal' })
  })

  it('preço em reais com o período', () => {
    expect(formatPlanPrice(1234.5)).toBe('R$ 1.234,50')
    expect(planPeriodSuffix('mensal')).toBe('/mês')
    expect(planPeriodSuffix('anual')).toBe('/ano')
  })
})

describe('serviço dos planos', () => {
  it('a página inicial recebe só os ativos, na ordem salva; banco fora do ar → lista vazia (seção oculta)', async () => {
    expect((await getPublicPlans()).map((item) => item.id)).toEqual(['a'])
    expect(await getPublicPlans()).toEqual([expect.not.objectContaining({ ativo: expect.anything() })])
    mocks.doc.mockRejectedValue(new Error('mongo fora'))
    expect(await getPublicPlans()).toEqual([])
  })

  it('salvar: versão otimista, audita antes/depois e avisa o card exatamente uma vez', async () => {
    const result = await updatePlans({ planos: [plan('a')], version: 2 }, actor)
    expect(result.version).toBe(3)
    expect(mocks.updateOne).toHaveBeenCalledWith({ _id: 'global', version: 2 }, expect.objectContaining({ $inc: { version: 1 } }))
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'PlanosPlataforma', acao: 'ATUALIZAR' }))
    expect(mocks.publish).toHaveBeenCalledTimes(1)
    expect(mocks.publish).toHaveBeenCalledWith(['private-integration-planos'], 'plans-updated', { version: 3 })
  })

  it('outra pessoa salvou antes → 409 sem gravar, auditar nem avisar; corrida no update → 409 sem avisar', async () => {
    await expect(updatePlans({ planos: [plan('a')], version: 1 }, actor)).rejects.toMatchObject({ status: 409 })
    expect(mocks.updateOne).not.toHaveBeenCalled()
    mocks.updateOne.mockResolvedValue({ matchedCount: 0, modifiedCount: 0, upsertedCount: 0 })
    await expect(updatePlans({ planos: [plan('a')], version: 2 }, actor)).rejects.toMatchObject({ status: 409 })
    expect(mocks.recordAudit).not.toHaveBeenCalled()
    expect(mocks.publish).not.toHaveBeenCalled()
  })

  it('primeira gravação cria o documento com a versão 1', async () => {
    mocks.doc.mockResolvedValue(null)
    mocks.updateOne.mockResolvedValue({ matchedCount: 0, modifiedCount: 0, upsertedCount: 1 })
    expect((await updatePlans({ planos: [plan('a')], version: 0 }, actor)).version).toBe(1)
    expect(mocks.updateOne).toHaveBeenCalledWith({ _id: 'global' }, { $setOnInsert: expect.objectContaining({ version: 1 }) }, { upsert: true })
  })
})
