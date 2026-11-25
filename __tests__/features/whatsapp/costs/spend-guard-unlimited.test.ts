import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  settings: null as Record<string, unknown> | null,
  plan: { nome: 'Lua', beneficios: [] as Array<{ feature: string; valor: number | null }> },
  estimate: vi.fn(),
  readPlan: vi.fn(),
  readSettings: vi.fn(),
  lastError: undefined as Error | undefined,
}))

const chain = (value: () => unknown) => {
  const query = { select: () => query, sort: () => query, lean: async () => value() }
  return query
}

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: (obj: { err?: Error }) => { mocks.lastError = obj.err } }) }))
vi.mock('@/lib/db/models/WhatsAppCostSettings', () => ({ WhatsAppCostSettings: { findOne: () => chain(mocks.readSettings) } }))
vi.mock('@/lib/db/models/AlertSettings', () => ({ AlertSettings: { findOne: () => chain(() => null) } }))
vi.mock('@/lib/db/models/WhatsAppNumber', () => ({ WhatsAppNumber: { find: () => chain(() => []) } }))
vi.mock('@/features/company-plan/services/company-plan-service', () => ({
  getCompanyPlanContext: mocks.readPlan,
}))
vi.mock('@/features/whatsapp/costs/cost-service', () => ({ estimateCompanyCost: mocks.estimate }))

import { checkSpendGuard } from '@/features/whatsapp/costs/spend-guard'
import { invalidateSpendState } from '@/features/whatsapp/costs/spend-status'

const input = (companyId: string) => ({ companyId, whatsappNumberId: 'n1', origem: 'campanha' as const, payload: 'template' as const })
const company = 'a00000000000000000000004'
const start = Date.parse('2026-11-25T12:00:00Z')
const at = (seconds: number) => vi.setSystemTime(start + seconds * 1000)
const unavailable = { allowed: false, code: 'WHATSAPP_SPEND_UNAVAILABLE' }

beforeEach(() => {
  vi.clearAllMocks()
  invalidateSpendState(company)
  at(0)
  mocks.settings = null
  mocks.plan.beneficios = []
  mocks.readPlan.mockImplementation(async () => ({ resolved: { plano: mocks.plan, desde: new Date('2026-11-01T12:00:00Z') } }))
  mocks.readSettings.mockImplementation(() => mocks.settings)
  mocks.estimate.mockRejectedValue(new Error('pricing indisponível'))
})
afterEach(() => vi.useRealTimers())

describe('guarda sem nenhum limite (ZC-45)', () => {
  it('recusa após expirar o cache se a configuração local falhar e libera assim que a leitura voltar', async () => {
    expect(await checkSpendGuard(input(company))).toEqual({ allowed: true })
    const error = new Error('falha interna na consulta de configuração')
    mocks.readSettings.mockImplementation(() => { throw error })
    at(29)
    expect(await checkSpendGuard(input(company))).toEqual({ allowed: true })
    expect(mocks.readSettings).toHaveBeenCalledTimes(1)
    at(30)
    expect(await checkSpendGuard(input(company))).toEqual({
      ...unavailable,
      retryable: true,
      message: 'Não foi possível conferir o limite de gasto com WhatsApp agora. Tente novamente em instantes.',
    })
    expect(mocks.lastError).toBe(error)
    mocks.readSettings.mockReturnValue(null)
    expect(await checkSpendGuard(input(company))).toEqual({ allowed: true })
    expect(mocks.estimate).not.toHaveBeenCalled()
  })

  it('não reutiliza o plano ilimitado quando a leitura falha após configurar um teto de R$ 0', async () => {
    mocks.plan.beneficios = [{ feature: 'gasto_whatsapp_mes', valor: null }]
    expect(await checkSpendGuard(input(company))).toEqual({ allowed: true })
    mocks.plan.beneficios = [{ feature: 'gasto_whatsapp_mes', valor: 0 }]
    mocks.readPlan.mockRejectedValueOnce(new Error('plano indisponível'))
    at(31)
    expect(await checkSpendGuard(input(company))).toMatchObject(unavailable)
    expect(mocks.estimate).not.toHaveBeenCalled()

    mocks.estimate.mockResolvedValue({ totalMicros: 0, porNumero: {} })
    expect(await checkSpendGuard(input(company))).toMatchObject({ allowed: false, code: 'PLAN_LIMIT_REACHED', retryable: false })
  })

  it.each(['sem confirmação', 'cache invalidado', 'plano com teto zero', 'número com teto', 'ambas as fontes indisponíveis'])('não libera por falha de leitura: %s', async (scenario) => {
    if (scenario !== 'sem confirmação') expect(await checkSpendGuard(input(company))).toEqual({ allowed: true })
    at(31)
    if (scenario === 'cache invalidado') invalidateSpendState(company)
    if (scenario === 'plano com teto zero') mocks.plan.beneficios = [{ feature: 'gasto_whatsapp_mes', valor: 0 }]
    if (scenario === 'número com teto') mocks.settings = { numeros: [{ whatsappNumberId: 'n1', limite: 10 }] }
    if (scenario !== 'número com teto') mocks.readSettings.mockImplementation(() => { throw new Error('configuração indisponível') })
    if (scenario === 'ambas as fontes indisponíveis' || scenario === 'número com teto') mocks.readPlan.mockRejectedValue(new Error('plano indisponível'))
    expect(await checkSpendGuard(input(company))).toMatchObject(unavailable)
    expect(mocks.estimate).not.toHaveBeenCalled()
  })
  it('plano sem a feature e empresa sem limites: libera sem agregar o consumo, mesmo com o cálculo falhando', async () => {
    const result = await checkSpendGuard(input('a00000000000000000000001'))
    expect(result, String(mocks.lastError?.stack)).toEqual({ allowed: true })
    expect(mocks.estimate).not.toHaveBeenCalled()
  })

  it('plano "Ilimitado" e limite vazio gravado: também libera sem agregar', async () => {
    mocks.plan.beneficios = [{ feature: 'gasto_whatsapp_mes', valor: null }]
    mocks.settings = { empresa: { limite: null, aoAtingir: 'bloquear_todos' }, numeros: [] }
    expect(await checkSpendGuard(input('a00000000000000000000002'))).toEqual({ allowed: true })
    expect(mocks.estimate).not.toHaveBeenCalled()
  })

  it('com algum limite, a falha do cálculo nega o envio (falha fechada só onde há o que proteger)', async () => {
    mocks.settings = { empresa: { limite: 100, aoAtingir: 'so_avisar' }, numeros: [] }
    expect(await checkSpendGuard(input('a00000000000000000000003'))).toMatchObject({ allowed: false, code: 'WHATSAPP_SPEND_UNAVAILABLE' })
    expect(mocks.estimate).toHaveBeenCalled()
  })
})
