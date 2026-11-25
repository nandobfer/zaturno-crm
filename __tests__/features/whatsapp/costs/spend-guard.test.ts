import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SpendLimitStateDto } from '@/features/whatsapp/costs/types'

const mocks = vi.hoisted(() => ({ state: vi.fn(), logError: vi.fn() }))

vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: mocks.logError }) }))
vi.mock('@/features/whatsapp/costs/spend-status', () => ({ spendDecisionState: mocks.state }))

import { assertSpendAllows, checkSpendGuard } from '@/features/whatsapp/costs/spend-guard'

const limitState = (over: Partial<SpendLimitStateDto> = {}): SpendLimitStateDto => ({
  escopo: 'empresa',
  numeroId: null,
  numeroTitulo: null,
  consumo: 0,
  limites: { plano: null, empresa: null, numero: null },
  vigente: null,
  percent: null,
  nivel: 'ok',
  atingido: false,
  excedido: 0,
  aoAtingir: 'so_avisar',
  acaoEfetiva: 'so_avisar',
  ...over,
})

const withState = (empresa: SpendLimitStateDto, plano: number | null = null, numeros: SpendLimitStateDto[] = []) =>
  mocks.state.mockResolvedValue({ empresa, numeros, plano: { nome: 'Lua', limite: plano }, forNumber: (id: string | null) => numeros.find((item) => item.numeroId === id) ?? empresa })

const input = { companyId: 'c1', whatsappNumberId: 'n1', origem: 'manual' as const, payload: 'other' as const }

beforeEach(() => vi.clearAllMocks())

describe('guarda de envio pelos limites de gasto (ZC-45)', () => {
  it('sem limite atingido: libera', async () => {
    withState(limitState())
    expect(await checkSpendGuard(input)).toEqual({ allowed: true })
  })

  it('empresa em "Bloquear todos": recusa com WHATSAPP_SPEND_LIMIT, não repetível; reação passa', async () => {
    withState(limitState({ consumo: 100, limites: { plano: null, empresa: 100, numero: null }, atingido: true, aoAtingir: 'bloquear_todos', acaoEfetiva: 'bloquear_todos' }))
    expect(await checkSpendGuard(input)).toMatchObject({ allowed: false, code: 'WHATSAPP_SPEND_LIMIT', retryable: false, message: 'O limite mensal de gasto com WhatsApp da empresa foi atingido.' })
    expect(await checkSpendGuard({ ...input, payload: 'reaction' })).toEqual({ allowed: true })
  })

  it('plano atingido com a empresa em "Só avisar": recusa como PLAN_LIMIT_REACHED (R3)', async () => {
    withState(limitState({ consumo: 50, limites: { plano: 50, empresa: null, numero: null }, atingido: true, acaoEfetiva: 'bloquear_todos' }), 50)
    expect(await checkSpendGuard(input)).toMatchObject({ allowed: false, code: 'PLAN_LIMIT_REACHED', retryable: false })
    await expect(assertSpendAllows(input)).rejects.toMatchObject({ status: 409, code: 'PLAN_LIMIT_REACHED' })
  })

  it('limite do número vale para o número, com a mensagem do número', async () => {
    const numero = limitState({ escopo: 'numero', numeroId: 'n1', consumo: 30, limites: { plano: null, empresa: null, numero: 30 }, atingido: true, aoAtingir: 'bloquear_templates', acaoEfetiva: 'bloquear_templates' })
    withState(limitState(), null, [numero])
    expect(await checkSpendGuard({ ...input, payload: 'template' })).toMatchObject({ allowed: false, message: 'O limite mensal de gasto com WhatsApp deste número foi atingido.' })
    expect(await checkSpendGuard(input)).toEqual({ allowed: true })
    expect(await checkSpendGuard({ ...input, whatsappNumberId: 'n2', payload: 'template' })).toEqual({ allowed: true })
  })

  it('a conferência prévia responde 409 com o texto pt-BR', async () => {
    withState(limitState({ consumo: 10, limites: { plano: null, empresa: 10, numero: null }, atingido: true, aoAtingir: 'pausar_campanhas', acaoEfetiva: 'pausar_campanhas' }))
    await expect(assertSpendAllows({ ...input, origem: 'campanha', payload: 'template' })).rejects.toMatchObject({ status: 409, code: 'WHATSAPP_SPEND_LIMIT' })
    await expect(assertSpendAllows(input)).resolves.toBeUndefined()
  })

  it('falha ao ler o estado nega o envio com recusa neutra, sem o erro interno', async () => {
    mocks.state.mockRejectedValue(new Error('MongoServerError: connection reset'))
    const result = await checkSpendGuard(input)
    expect(result).toMatchObject({ allowed: false, code: 'WHATSAPP_SPEND_UNAVAILABLE', retryable: true })
    expect(JSON.stringify(result)).not.toContain('Mongo')
    expect(mocks.logError).toHaveBeenCalled()
  })
})
