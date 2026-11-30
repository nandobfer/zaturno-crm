import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ doc: vi.fn(), updateOne: vi.fn(), applyPlansChange: vi.fn() }))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/PlatformPlans', () => ({
  PLATFORM_PLANS_ID: 'global',
  PlatformPlans: { findById: () => ({ lean: () => mocks.doc() }), updateOne: mocks.updateOne },
}))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/features/company-plan/services/plans-change', () => ({ applyPlansChange: mocks.applyPlansChange }))

import { plansListSchema, planSchema, planThresholdsSchema, plansUpdateSchema } from '@/features/plans/schemas'
import { getPlansSettings, getPublicPlans, updatePlans } from '@/features/plans/services/plans-service'
import { emptyPlan, reorderPlans, upsertPlan } from '@/features/plans/utils/plan-list'
import { formatAnnualPrice, formatMonthlyPrice, formatPlanPrice, isFreePlan } from '@/features/plans/utils/format-price'
import { annualMonthlyFromTotal, annualPricesMatch, annualTotalFromMonthly } from '@/features/plans/utils/annual-price'
import { normalizeStoredPlans } from '@/features/plans/utils/stored-plans'
import { productTargetOf } from '@/features/plans/utils/product-versions'
import { moduleTestRuntime } from '../../helpers/module-runtime'

/** ZC-76: a gravação, a auditoria e o aviso são do módulo `/planos` da biblioteca, com as injeções do CRM. */
let central: ReturnType<typeof moduleTestRuntime>

const plan = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  nome: `Plano ${id}`,
  publico: '',
  precoMensal: 50,
  precoAnualMensal: 45,
  precoAnualTotal: 540,
  beneficios: [{ rotulo: 'Até 1.500 clientes', feature: 'clientes' as const, valor: 1500 }],
  destaque: false,
  padrao: false,
  ativo: true,
  ...over,
})
const limiares = { alerta: 80, critico: 95 }
const actor = { userId: 'u1', authId: 'u1' }

beforeEach(() => {
  vi.clearAllMocks()
  central = moduleTestRuntime()
  mocks.doc.mockResolvedValue({ _id: 'global', version: 2, planos: [plan('a', { padrao: true }), plan('b', { ativo: false })], limiares })
  mocks.updateOne.mockResolvedValue({ matchedCount: 1, modifiedCount: 1, upsertedCount: 0 })
})

describe('regras dos planos', () => {
  it('lista: ao menos um plano, sem limite, exatamente um padrão ativo e no máximo um com o selo "Mais escolhido"', () => {
    expect(plansListSchema.safeParse([]).success).toBe(false)
    expect(plansListSchema.safeParse(Array.from({ length: 12 }, (_, i) => plan(String(i), { padrao: i === 0 }))).success).toBe(true)
    const twoFeatured = plansListSchema.safeParse([plan('a', { destaque: true, padrao: true }), plan('b', { destaque: true })])
    expect(twoFeatured.success).toBe(false)
    expect(twoFeatured.error?.issues[0]?.message).toBe('Só um plano pode ter o selo "Mais escolhido"')
    expect(plansListSchema.safeParse([plan('a'), plan('b')]).error?.issues[0]?.message).toBe('Marque exatamente um plano como padrão')
    expect(plansListSchema.safeParse([plan('a', { padrao: true }), plan('b', { padrao: true })]).success).toBe(false)
    expect(plansListSchema.safeParse([plan('a', { padrao: true, ativo: false })]).success).toBe(false)
  })

  it('benefício: feature obrigatória, sem repetir no plano; valor inteiro ≥ 0 ou "Ilimitado"; usuários ≥ 1; vaga adicional é preço sem "Ilimitado"', () => {
    expect(planSchema.safeParse(plan('a', { beneficios: [] })).success).toBe(false)
    expect(planSchema.safeParse(plan('a', { beneficios: [{ rotulo: ' ', feature: 'clientes', valor: 1 }] })).success).toBe(false)
    expect(planSchema.safeParse(plan('a', { beneficios: [{ rotulo: 'X', feature: 'outra', valor: 1 }] })).success).toBe(false)
    const repeated = planSchema.safeParse(plan('a', { beneficios: [{ rotulo: 'A', feature: 'clientes', valor: 1 }, { rotulo: 'B', feature: 'clientes', valor: 2 }] }))
    expect(repeated.error?.issues[0]?.message).toBe('Esta feature já está em outro benefício')
    expect(planSchema.safeParse(plan('a', { beneficios: [{ rotulo: 'A', feature: 'clientes', valor: 0 }] })).success).toBe(true)
    expect(planSchema.safeParse(plan('a', { beneficios: [{ rotulo: 'A', feature: 'clientes', valor: null }] })).success).toBe(true)
    expect(planSchema.safeParse(plan('a', { beneficios: [{ rotulo: 'A', feature: 'clientes', valor: 1.5 }] })).success).toBe(false)
    expect(planSchema.safeParse(plan('a', { beneficios: [{ rotulo: 'A', feature: 'usuarios', valor: 0 }] })).success).toBe(false)
    expect(planSchema.safeParse(plan('a', { beneficios: [{ rotulo: 'A', feature: 'usuarios', valor: null }] })).success).toBe(true)
    expect(planSchema.safeParse(plan('a', { beneficios: [{ rotulo: 'A', feature: 'vaga_adicional', valor: 29.9 }] })).success).toBe(true)
    expect(planSchema.safeParse(plan('a', { beneficios: [{ rotulo: 'A', feature: 'vaga_adicional', valor: null }] })).success).toBe(false)
  })

  it('preços: mensal e anual obrigatórios, ≥ 0, 2 casas; os dois do anual precisam conferir (×12 / ÷12)', () => {
    expect(planSchema.safeParse(plan('a', { precoMensal: -1 })).success).toBe(false)
    expect(planSchema.safeParse(plan('a', { precoMensal: 10.555 })).success).toBe(false)
    expect(planSchema.safeParse(plan('a', { precoAnualTotal: 600 })).success).toBe(false)
    expect(planSchema.safeParse(plan('a', { precoMensal: 0, precoAnualMensal: 0, precoAnualTotal: 0 })).success).toBe(true)
    expect(annualTotalFromMonthly(45)).toBe(540)
    expect(annualMonthlyFromTotal(540)).toBe(45)
    // Total digitado gera o valor por mês arredondado em 2 casas (100 ÷ 12 = 8,33) e o par continua válido.
    expect(annualMonthlyFromTotal(100)).toBe(8.33)
    expect(annualPricesMatch(8.33, 100)).toBe(true)
    expect(planSchema.safeParse(plan('a', { precoAnualMensal: 8.33, precoAnualTotal: 100 })).success).toBe(true)
  })

  it('limiares: o primeiro ponto sempre antes do segundo', () => {
    expect(planThresholdsSchema.safeParse({ alerta: 80, critico: 95 }).success).toBe(true)
    expect(planThresholdsSchema.safeParse({ alerta: 95, critico: 80 }).success).toBe(false)
    expect(planThresholdsSchema.safeParse({ alerta: 80, critico: 80 }).success).toBe(false)
  })

  it('formulário: marcar o selo ou o padrão tira dos outros; reordenar segue os ids; plano novo começa com um benefício', () => {
    const list = [plan('a', { destaque: true, padrao: true }), plan('b')]
    expect(upsertPlan(list, plan('b', { destaque: true })).map((item) => item.destaque)).toEqual([false, true])
    expect(upsertPlan(list, plan('b', { padrao: true })).map((item) => item.padrao)).toEqual([false, true])
    expect(upsertPlan(list, plan('c')).map((item) => item.id)).toEqual(['a', 'b', 'c'])
    expect(reorderPlans(list, ['b', 'a']).map((item) => item.id)).toEqual(['b', 'a'])
    expect(emptyPlan('n')).toMatchObject({ id: 'n', ativo: true, destaque: false, padrao: false, precoMensal: 0, beneficios: [{ feature: 'usuarios', valor: 1 }] })
  })

  it('card: "R$ 50/mês" e "ou R$ 45/mês no plano anual (R$ 540 por ano)"; tudo em 0 é "Grátis"', () => {
    expect(formatPlanPrice(1234.5)).toBe('R$ 1.234,50')
    expect(formatMonthlyPrice(plan('a'))).toBe('R$ 50/mês')
    expect(formatAnnualPrice(plan('a'))).toBe('ou R$ 45/mês no plano anual (R$ 540 por ano)')
    expect(formatAnnualPrice(plan('a', { precoAnualMensal: 8.33, precoAnualTotal: 100 }))).toBe('ou R$ 8,33/mês no plano anual (R$ 100 por ano)')
    expect(isFreePlan(plan('a', { precoMensal: 0, precoAnualMensal: 0, precoAnualTotal: 0 }))).toBe(true)
    expect(isFreePlan(plan('a'))).toBe(false)
  })

  it('leitura: documento ainda no formato antigo é convertido e ganha exatamente um padrão', () => {
    const planos = normalizeStoredPlans([
      { id: 'l', nome: 'Lua', preco: 0, periodo: 'mensal', beneficios: ['Até 100 clientes cadastrados'], destaque: false, ativo: true },
      { id: 't', nome: 'Terra', preco: 50, periodo: 'mensal', beneficios: ['CRM'], destaque: true, ativo: true },
    ])
    expect(planos.map((item) => item.padrao)).toEqual([true, false])
    expect(planos[0]?.beneficios).toEqual([{ rotulo: 'Até 100 clientes cadastrados', feature: 'clientes', valor: 100 }])
    expect(planos[1]).toMatchObject({ precoMensal: 50, precoAnualMensal: 45, precoAnualTotal: 540, beneficios: [] })
  })
})

describe('serviço dos planos', () => {
  it('a página inicial recebe só os ativos, na ordem salva, sem o selo de padrão; lista vazia e banco fora do ar → lista vazia (seção oculta)', async () => {
    expect((await getPublicPlans()).map((item) => item.id)).toEqual(['a'])
    expect(await getPublicPlans()).toEqual([expect.not.objectContaining({ ativo: expect.anything(), padrao: expect.anything() })])
    mocks.doc.mockResolvedValue({ _id: 'global', version: 1, planos: [] })
    expect(await getPublicPlans()).toEqual([])
    mocks.doc.mockRejectedValue(new Error('mongo fora'))
    expect(await getPublicPlans()).toEqual([])
  })

  it('salvar: versão otimista, audita antes/depois (com os limiares), repercute nas empresas e avisa o card exatamente uma vez', async () => {
    const next = [plan('b', { padrao: true })]
    const result = await updatePlans({ planos: next, limiares: { alerta: 70, critico: 90 }, version: 2 }, actor)
    expect(result).toMatchObject({ version: 3, limiares: { alerta: 70, critico: 90 } })
    expect(mocks.updateOne).toHaveBeenCalledWith(expect.objectContaining({ _id: 'global', version: 2 }), expect.objectContaining({ $inc: { version: 1 }, $set: expect.objectContaining({ limiares: { alerta: 70, critico: 90 } }) }))
    expect(central.audit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'PlanosPlataforma', acao: 'ATUALIZAR', antes: expect.objectContaining({ limiares }) }))
    expect(mocks.applyPlansChange).toHaveBeenCalledWith(expect.arrayContaining([expect.objectContaining({ id: 'a', padrao: true })]), next, actor)
    expect(central.trigger).toHaveBeenCalledTimes(1)
    expect(central.trigger).toHaveBeenCalledWith('private-integration-planos', 'plans-updated', { version: 3 })
  })

  it('outra pessoa salvou antes → 409 VERSION_CONFLICT sem gravar, auditar nem avisar; corrida no update → 409 sem avisar', async () => {
    await expect(updatePlans({ planos: [plan('a', { padrao: true })], limiares, version: 1 }, actor)).rejects.toMatchObject({ status: 409, code: 'VERSION_CONFLICT' })
    expect(mocks.updateOne).not.toHaveBeenCalled()
    mocks.updateOne.mockResolvedValue({ matchedCount: 0, modifiedCount: 0, upsertedCount: 0 })
    await expect(updatePlans({ planos: [plan('a', { padrao: true })], limiares, version: 2 }, actor)).rejects.toMatchObject({ status: 409 })
    expect(central.audit).not.toHaveBeenCalled()
    expect(mocks.applyPlansChange).not.toHaveBeenCalled()
    expect(central.trigger).not.toHaveBeenCalled()
  })

  it('ZC-23: texto do botão de assinatura: padrão "Assinar", 1 a 30 caracteres, mantido quando o editor não manda', async () => {
    expect((await getPlansSettings()).textoBotaoAssinatura).toBe('Assinar')
    expect(plansUpdateSchema.safeParse({ planos: [plan('a', { padrao: true })], limiares, textoBotaoAssinatura: '', version: 2 }).success).toBe(false)
    expect(plansUpdateSchema.safeParse({ planos: [plan('a', { padrao: true })], limiares, textoBotaoAssinatura: 'x'.repeat(31), version: 2 }).success).toBe(false)
    const saved = await updatePlans({ planos: [plan('a', { padrao: true })], limiares, textoBotaoAssinatura: 'Quero este', version: 2 }, actor)
    expect(saved.textoBotaoAssinatura).toBe('Quero este')
    mocks.doc.mockResolvedValue({ _id: 'global', version: 2, planos: [plan('a', { padrao: true })], limiares, textoBotaoAssinatura: 'Contratar' })
    expect((await updatePlans({ planos: [plan('a', { padrao: true })], limiares, version: 2 }, actor)).textoBotaoAssinatura).toBe('Contratar')
  })

  it('ZC-23: o editor não manda os produtos do gateway (o schema recusa) e a gravação os recalcula do estado SALVO', async () => {
    expect(plansUpdateSchema.safeParse({ planos: [{ ...plan('a', { padrao: true }), pagamentos: {} }], limiares, version: 2 }).success).toBe(false)
    const v1 = { productId: 'prod_1', externalId: 'zaturno-a-mensal-v1', versao: 1, ...productTargetOf(plan('a', { padrao: true, precoMensal: 50 }), 'mensal')!, criadoEm: '2026-11-01T00:00:00.000Z', estado: 'sincronizado' }
    const saved = { ...plan('a', { padrao: true, precoMensal: 50 }), pagamentos: { abacatepay: { teste: { mensal: v1, anual: null, vaga: null, historico: [] } } } }
    mocks.doc.mockResolvedValue({ _id: 'global', version: 2, produtosVersao: 4, planos: [saved], limiares })
    // Preço mensal mudou: nasce a v2 pendente e a v1 vai para o histórico.
    await updatePlans({ planos: [plan('a', { padrao: true, precoMensal: 60 })], limiares, version: 2 }, actor)
    const [filter, update] = mocks.updateOne.mock.calls.at(-1)!
    expect(filter).toEqual({ _id: 'global', version: 2, produtosVersao: 4 })
    const products = update.$set.planos[0].pagamentos.abacatepay.teste
    expect(products.mensal).toMatchObject({ versao: 2, estado: 'pendente', productId: null, precoCentavos: 6000, externalId: 'zaturno-a-mensal-v2' })
    expect(products.historico).toEqual([v1])
    // Mudou só o destaque: nada versiona (a referência salva continua).
    mocks.updateOne.mockClear()
    await updatePlans({ planos: [plan('a', { padrao: true, precoMensal: 50, destaque: true })], limiares, version: 2 }, actor)
    expect(mocks.updateOne.mock.calls.at(-1)![1].$set.planos[0].pagamentos.abacatepay.teste.mensal).toEqual(v1)
  })

  it('primeira gravação cria o documento com a versão 1', async () => {
    mocks.doc.mockResolvedValue(null)
    mocks.updateOne.mockResolvedValue({ matchedCount: 0, modifiedCount: 0, upsertedCount: 1 })
    expect((await updatePlans({ planos: [plan('a', { padrao: true })], limiares, version: 0 }, actor)).version).toBe(1)
    expect(mocks.updateOne).toHaveBeenCalledWith({ _id: 'global' }, { $setOnInsert: expect.objectContaining({ version: 1 }) }, { upsert: true })
  })
})
