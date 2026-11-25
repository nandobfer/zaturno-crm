import { beforeEach, describe, expect, it, vi } from 'vitest'
import { companyCtx } from '../../../helpers/auth'

const mocks = vi.hoisted(() => ({
  numberExists: vi.fn(),
  updateOne: vi.fn(),
  audit: vi.fn(),
  publish: vi.fn(),
  evaluate: vi.fn(),
  invalidate: vi.fn(),
  settings: { empresa: { limite: null as number | null, aoAtingir: 'so_avisar' }, numeros: [] as Array<Record<string, unknown>> },
  overview: vi.fn(),
}))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/db/models/WhatsAppNumber', () => ({ WhatsAppNumber: { exists: mocks.numberExists } }))
vi.mock('@/lib/db/models/WhatsAppCostSettings', () => ({ WhatsAppCostSettings: { updateOne: mocks.updateOne } }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.audit }))
vi.mock('@/lib/pusher/channels', () => ({ publishCompanyEvent: mocks.publish }))
vi.mock('@/features/alerts/services/alert-engine', () => ({ evaluateAlertType: mocks.evaluate }))
vi.mock('@/features/whatsapp/costs/spend-status', () => ({ loadSpendSettings: async () => mocks.settings, getSpendOverview: mocks.overview, invalidateSpendState: mocks.invalidate }))

import { saveSpendLimit } from '@/features/whatsapp/costs/limits-service'

const NUMBER_ID = 'abababababababababababab'
const ctx = () => companyCtx(['admin'])

beforeEach(() => {
  vi.clearAllMocks()
  mocks.numberExists.mockResolvedValue({ _id: NUMBER_ID })
  mocks.publish.mockResolvedValue(undefined)
  mocks.overview.mockResolvedValue({ empresa: { consumo: 120 }, numeros: [{ numeroId: NUMBER_ID, consumo: 30 }] })
})

describe('definir limite mensal (ZC-45)', () => {
  it('empresa: grava, audita antes/depois, avisa em tempo real (payload vazio), reavalia o alerta e invalida o estado', async () => {
    const c = ctx()
    const result = await saveSpendLimit(c, { escopo: 'empresa', limite: 100, aoAtingir: 'bloquear_todos' })
    expect(mocks.updateOne).toHaveBeenCalledWith({ companyId: expect.anything() }, expect.objectContaining({ $set: expect.objectContaining({ empresa: { limite: 100, aoAtingir: 'bloquear_todos' } }) }), { upsert: true })
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'LimiteGastoWhatsApp', acao: 'ATUALIZAR', companyId: c.companyId, antes: { escopo: 'empresa', limite: null, aoAtingir: 'so_avisar' }, depois: { escopo: 'empresa', limite: 100, aoAtingir: 'bloquear_todos' } }))
    expect(mocks.publish).toHaveBeenCalledWith({ companyId: c.companyId, filialId: null, event: 'whatsapp-costs-changed', payload: {} })
    expect(mocks.evaluate).toHaveBeenCalledWith(c.companyId, 'custo_whatsapp', expect.any(Date))
    expect(mocks.invalidate).toHaveBeenCalledWith(c.companyId)
    // 120 já gastos no ciclo ≥ 100: "Este valor já foi ultrapassado neste mês."
    expect(result.acimaDoConsumo).toBe(true)
  })

  it('número: abaixo do consumido não avisa; limite vazio remove o número da lista', async () => {
    expect((await saveSpendLimit(ctx(), { escopo: 'numero', numeroId: NUMBER_ID, limite: 31, aoAtingir: 'pausar_campanhas' })).acimaDoConsumo).toBe(false)
    mocks.settings.numeros = [{ whatsappNumberId: NUMBER_ID, limite: 31, aoAtingir: 'pausar_campanhas' }]
    await saveSpendLimit(ctx(), { escopo: 'numero', numeroId: NUMBER_ID, limite: null, aoAtingir: 'so_avisar' })
    expect(mocks.updateOne).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({ $set: expect.objectContaining({ numeros: [] }) }), { upsert: true })
    mocks.settings.numeros = []
  })

  it('número de outra empresa → 404, sem gravar nem auditar', async () => {
    mocks.numberExists.mockResolvedValue(null)
    await expect(saveSpendLimit(ctx(), { escopo: 'numero', numeroId: NUMBER_ID, limite: 10, aoAtingir: 'so_avisar' })).rejects.toMatchObject({ status: 404 })
    expect(mocks.updateOne).not.toHaveBeenCalled()
    expect(mocks.audit).not.toHaveBeenCalled()
  })
})
