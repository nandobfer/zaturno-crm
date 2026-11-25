import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  settings: null as Record<string, unknown> | null,
  plan: { nome: 'Lua', beneficios: [] as Array<{ feature: string; valor: number | null }> },
  estimate: vi.fn(),
  lastError: undefined as Error | undefined,
}))

const chain = (value: () => unknown) => {
  const query = { select: () => query, sort: () => query, lean: async () => value() }
  return query
}

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: (obj: { err?: Error }) => { mocks.lastError = obj.err } }) }))
vi.mock('@/lib/db/models/WhatsAppCostSettings', () => ({ WhatsAppCostSettings: { findOne: () => chain(() => mocks.settings) } }))
vi.mock('@/lib/db/models/AlertSettings', () => ({ AlertSettings: { findOne: () => chain(() => null) } }))
vi.mock('@/lib/db/models/WhatsAppNumber', () => ({ WhatsAppNumber: { find: () => chain(() => []) } }))
vi.mock('@/features/company-plan/services/company-plan-service', () => ({
  getCompanyPlanContext: async () => ({ resolved: { plano: mocks.plan, desde: new Date('2026-11-01T12:00:00Z') } }),
}))
vi.mock('@/features/whatsapp/costs/cost-service', () => ({ estimateCompanyCost: mocks.estimate }))

import { checkSpendGuard } from '@/features/whatsapp/costs/spend-guard'

const input = (companyId: string) => ({ companyId, whatsappNumberId: 'n1', origem: 'campanha' as const, payload: 'template' as const })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.settings = null
  mocks.plan.beneficios = []
  mocks.estimate.mockRejectedValue(new Error('pricing indisponível'))
})

describe('guarda sem nenhum limite (ZC-45, revisão F1)', () => {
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
