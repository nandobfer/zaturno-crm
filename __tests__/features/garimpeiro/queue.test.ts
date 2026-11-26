import { beforeEach, describe, expect, it, vi } from 'vitest'

type Doc = Record<string, unknown> & { _id: string }

const mocks = vi.hoisted(() => ({
  runs: [] as Doc[],
  settings: [] as Array<{ companyId: string }>,
  globalOn: vi.fn(),
  preflight: vi.fn(),
  publish: vi.fn(),
  runTurn: vi.fn(),
  seq: 0,
}))

const matches = (doc: Doc, filter: Record<string, unknown>) =>
  Object.entries(filter).every(([key, cond]) => {
    const value = doc[key]
    if (cond && typeof cond === 'object' && !(cond instanceof Date) && '$lt' in (cond as object)) return value instanceof Date && value < (cond as { $lt: Date }).$lt
    return String(value) === String(cond)
  })

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/GarimpeiroRun', () => ({
  GarimpeiroRun: {
    create: async (doc: Record<string, unknown>) => {
      if (doc.pendente && mocks.runs.some((run) => run.pendente && String(run.companyId) === String(doc.companyId))) throw Object.assign(new Error('dup'), { code: 11000 })
      const created = { ...doc, _id: `run-${++mocks.seq}` } as Doc
      mocks.runs.push(created)
      return created
    },
    find: (filter: Record<string, unknown>) => ({ select: () => ({ lean: async () => mocks.runs.filter((run) => matches(run, filter)) }) }),
    findOne: (filter: Record<string, unknown>) => ({
      sort: () => ({ select: () => ({ lean: async () => [...mocks.runs].filter((run) => matches(run, filter)).sort((a, b) => Number(b.queuedAt) - Number(a.queuedAt))[0] ?? null }) }),
    }),
    updateOne: async (filter: Record<string, unknown>, update: { $set: Record<string, unknown>; $inc?: Record<string, number> }) => {
      const doc = mocks.runs.find((run) => matches(run, filter))
      if (doc) Object.assign(doc, update.$set)
      if (doc && update.$inc) for (const [key, n] of Object.entries(update.$inc)) doc[key] = Number(doc[key] ?? 0) + n
      return { matchedCount: doc ? 1 : 0, modifiedCount: doc ? 1 : 0 }
    },
    findOneAndUpdate: (filter: Record<string, unknown>, update: { $set: Record<string, unknown> }) => ({
      lean: async () => {
        const doc = mocks.runs.filter((run) => matches(run, filter)).sort((a, b) => Number(a.queuedAt) - Number(b.queuedAt))[0]
        if (!doc) return null
        Object.assign(doc, update.$set)
        return { ...doc }
      },
    }),
  },
}))
vi.mock('@/lib/db/models/GarimpeiroSettings', () => ({ GarimpeiroSettings: { find: () => ({ select: () => ({ lean: async () => mocks.settings }) }) } }))
vi.mock('@/features/ai/server/settings', () => ({ isGarimpeiroGlobalOn: mocks.globalOn }))
vi.mock('@/features/garimpeiro/services/preflight', () => ({ checkGarimpeiroPreflight: mocks.preflight }))
vi.mock('@/features/garimpeiro/services/events', () => ({ publishRunUpdated: mocks.publish }))
vi.mock('@/features/garimpeiro/engine/lifecycle', () => ({ runGarimpeiroTurn: mocks.runTurn }))

import { enqueueGarimpeiroCycle, liveTurns, pumpGarimpeiroQueue, reconcileStaleRuns } from '@/features/garimpeiro/services/queue'

const company = (n: number) => String(n).padStart(24, 'a')

beforeEach(() => {
  vi.clearAllMocks()
  mocks.runs = []
  mocks.settings = []
  mocks.seq = 0
  liveTurns().clear()
  mocks.globalOn.mockResolvedValue(true)
  mocks.preflight.mockResolvedValue(null)
  mocks.publish.mockResolvedValue(undefined)
  // Turnos que não terminam durante o teste: ocupam a vaga.
  mocks.runTurn.mockImplementation(() => new Promise(() => undefined))
})

describe('fila do Agente Garimpeiro', () => {
  it('cada disparo atende todas as empresas ligadas; recusada no preflight fica no histórico sem contar', async () => {
    mocks.settings = [{ companyId: company(1) }, { companyId: company(2) }]
    mocks.preflight.mockImplementation(async (id: string) => (id === company(2) ? 'Configuração incompleta: defina a pontuação mínima' : null))
    const summary = await enqueueGarimpeiroCycle()
    expect(summary).toContain('1 na fila')
    expect(summary).toContain('1 recusada')
    const refused = mocks.runs.find((run) => run.companyId === company(2))!
    expect(refused).toMatchObject({ status: 'recusada', pendente: false, motivoRecusa: 'Configuração incompleta: defina a pontuação mínima' })
    expect(mocks.runs.find((run) => run.companyId === company(1))?.status).toBe('executando')
    expect(mocks.runTurn).toHaveBeenCalledTimes(1)
  })

  it('mesma recusa nos ciclos seguintes atualiza a última (contador) em vez de criar outra', async () => {
    mocks.settings = [{ companyId: company(2) }]
    mocks.preflight.mockResolvedValue('Limite de execuções por mês atingido')
    await enqueueGarimpeiroCycle()
    await enqueueGarimpeiroCycle()
    expect(mocks.runs).toHaveLength(1)
    expect(mocks.runs[0]).toMatchObject({ status: 'recusada', repeticoes: 1 })
    mocks.preflight.mockResolvedValue('Configuração incompleta: defina a pontuação mínima')
    await enqueueGarimpeiroCycle()
    expect(mocks.runs).toHaveLength(2)
  })

  it('prévia (OPEX_PREVIEW): o agendamento não roda — não enfileira nem anda a fila', async () => {
    vi.stubEnv('OPEX_PREVIEW', '1')
    try {
      mocks.settings = [{ companyId: company(1) }]
      mocks.runs.push({ _id: 'run-y', companyId: company(3), status: 'na_fila', pendente: true, queuedAt: new Date() })
      expect(await enqueueGarimpeiroCycle()).toMatch(/prévia/)
      await pumpGarimpeiroQueue()
      expect(mocks.runs).toHaveLength(1)
      expect(mocks.runs[0]!.status).toBe('na_fila')
      expect(mocks.preflight).not.toHaveBeenCalled()
      expect(mocks.runTurn).not.toHaveBeenCalled()
    } finally {
      vi.unstubAllEnvs()
    }
  })

  it('global desligado: o ciclo devolve o motivo e não enfileira nada', async () => {
    mocks.globalOn.mockResolvedValue(false)
    mocks.settings = [{ companyId: company(1) }]
    expect(await enqueueGarimpeiroCycle()).toMatch(/desligado/)
    expect(mocks.runs).toHaveLength(0)
  })

  it('no máximo uma pendente por empresa: o segundo disparo não duplica', async () => {
    mocks.settings = [{ companyId: company(1) }]
    await enqueueGarimpeiroCycle()
    const again = await enqueueGarimpeiroCycle()
    expect(again).toContain('1 já pendente')
    expect(mocks.runs.filter((run) => run.pendente)).toHaveLength(1)
  })

  it('até 3 turnos simultâneos; os demais esperam na fila', async () => {
    mocks.settings = [1, 2, 3, 4, 5].map((n) => ({ companyId: company(n) }))
    await enqueueGarimpeiroCycle()
    expect(mocks.runTurn).toHaveBeenCalledTimes(3)
    expect(mocks.runs.filter((run) => run.status === 'na_fila')).toHaveLength(2)
    expect(liveTurns().size).toBe(3)
  })

  it('o claim confere de novo: global desligado ou plano esgotado depois de enfileirar → recusada', async () => {
    mocks.runs.push({ _id: 'run-x', companyId: company(7), status: 'na_fila', pendente: true, queuedAt: new Date() })
    mocks.preflight.mockResolvedValue('O Agente Garimpeiro está desligado em Integrações › Inteligência artificial')
    await pumpGarimpeiroQueue()
    expect(mocks.runs[0]).toMatchObject({ status: 'recusada', pendente: false })
    expect(mocks.runTurn).not.toHaveBeenCalled()
  })
})

describe('reconciliação de turnos interrompidos', () => {
  it('sem batimento há mais de 90 s e sem turno vivo vira erro acionável; vivo no processo fica', async () => {
    const now = new Date('2026-11-26T12:00:00Z')
    const old = new Date(now.getTime() - 120_000)
    mocks.runs.push({ _id: 'morto', companyId: company(1), status: 'executando', pendente: true, heartbeatAt: old, startedAt: old })
    mocks.runs.push({ _id: 'vivo', companyId: company(2), status: 'executando', pendente: true, heartbeatAt: old, startedAt: old })
    mocks.runs.push({ _id: 'recente', companyId: company(3), status: 'executando', pendente: true, heartbeatAt: new Date(now.getTime() - 10_000), startedAt: old })
    liveTurns().set('vivo', new AbortController())
    expect(await reconcileStaleRuns(now)).toBe(1)
    expect(mocks.runs[0]).toMatchObject({ status: 'erro', pendente: false, resultado: 'falha' })
    expect(String(mocks.runs[0]!.erro)).toMatch(/interrompido/)
    expect(mocks.runs[1]!.status).toBe('executando')
    expect(mocks.runs[2]!.status).toBe('executando')
  })
})
