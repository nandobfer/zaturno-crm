import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  updates: [] as Array<{ filter: unknown; update: { $set: Record<string, unknown> } }>,
  consume: vi.fn(),
  execute: vi.fn(),
  publish: vi.fn(),
  feature: { timeoutMinutes: 10 },
}))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/GarimpeiroRun', () => ({
  GarimpeiroRun: {
    updateOne: async (filter: unknown, update: { $set: Record<string, unknown> }) => {
      mocks.updates.push({ filter, update })
      return {}
    },
  },
}))
vi.mock('@/lib/db/models/GarimpeiroSettings', () => ({ GarimpeiroSettings: { updateOne: vi.fn(async () => ({})) } }))
vi.mock('@/features/ai/server/settings', () => ({ loadAiFeature: async () => ({ settings: mocks.feature }) }))
vi.mock('@/features/company-plan/services/plan-limits', () => ({ PlanLimitError: class PlanLimitError extends Error {} }))
vi.mock('@/features/garimpeiro/services/plan', () => ({ consumeRunQuota: mocks.consume }))
vi.mock('@/features/garimpeiro/services/events', () => ({ publishRunUpdated: mocks.publish }))
vi.mock('@/features/garimpeiro/services/run-service', () => ({ appendStep: vi.fn(async () => undefined) }))
vi.mock('@/features/garimpeiro/engine/turn', () => ({ executeGarimpeiroTurn: mocks.execute }))

import { Types } from 'mongoose'
import { PlanLimitError } from '@/features/company-plan/services/plan-limits'
import { runGarimpeiroTurn } from '@/features/garimpeiro/engine/lifecycle'

const run = () => ({ _id: new Types.ObjectId(), companyId: new Types.ObjectId(), startedAt: new Date() }) as never
const finalSet = () => mocks.updates.at(-1)!.update.$set

beforeEach(() => {
  vi.clearAllMocks()
  mocks.updates = []
  mocks.consume.mockResolvedValue({})
  mocks.publish.mockResolvedValue(undefined)
})

describe('ciclo de vida do turno do Agente Garimpeiro', () => {
  it('conta a execução e grava a entrega', async () => {
    const clientId = new Types.ObjectId().toHexString()
    mocks.execute.mockResolvedValue({ resultado: 'entregue', resumo: 'Entreguei a Padaria Sol', clientId, leadId: null })
    await runGarimpeiroTurn(run(), new AbortController())
    expect(mocks.consume).toHaveBeenCalledTimes(1)
    expect(finalSet()).toMatchObject({ status: 'concluida', pendente: false, resultado: 'entregue', resumo: 'Entreguei a Padaria Sol' })
  })

  it('limite de execuções atingido: recusada sem rodar o turno', async () => {
    mocks.consume.mockRejectedValue(new PlanLimitError('Limite de execuções por dia atingido'))
    await runGarimpeiroTurn(run(), new AbortController())
    expect(mocks.execute).not.toHaveBeenCalled()
    expect(finalSet()).toMatchObject({ status: 'recusada', pendente: false, motivoRecusa: 'Limite de execuções por dia atingido' })
  })

  it('interrompido: fecha depois da folga mesmo que o motor ignore o sinal (libera a vaga)', async () => {
    mocks.execute.mockImplementation(() => new Promise(() => undefined))
    const controller = new AbortController()
    const done = runGarimpeiroTurn(run(), controller, { graceMs: 5 })
    await new Promise((resolve) => setTimeout(resolve, 5))
    controller.abort()
    await done
    expect(finalSet()).toMatchObject({ status: 'erro', pendente: false, resultado: 'falha' })
    expect(String(finalSet().erro)).toMatch(/Tempo-limite/)
  })

  it('sem resultado (busca indisponível) conclui contada, sem virar erro', async () => {
    mocks.execute.mockResolvedValue({ resultado: 'sem_resultado', resumo: 'O motor de busca ficou indisponível durante a execução', clientId: null, leadId: null })
    await runGarimpeiroTurn(run(), new AbortController())
    expect(mocks.consume).toHaveBeenCalledTimes(1)
    expect(finalSet()).toMatchObject({ status: 'concluida', resultado: 'sem_resultado' })
  })
})
