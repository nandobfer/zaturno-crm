import { beforeEach, describe, expect, it, vi } from 'vitest'

type Row = Record<string, unknown> & { _id: string; chave: string; status: string; historico: Array<{ tipo: string; porNome: string }> }

const mocks = vi.hoisted(() => ({ rows: [] as Row[], publish: vi.fn(), settings: vi.fn(), rules: {} as Record<string, ReturnType<typeof vi.fn>> }))

const str = (value: unknown) => (value === null || value === undefined ? null : String(value))
function matches(row: Row, filter: Record<string, unknown>): boolean {
  return Object.entries(filter).every(([key, condition]) => {
    const value = str(row[key])
    if (condition && typeof condition === 'object' && !('toHexString' in condition)) {
      const ops = condition as Record<string, unknown[]>
      if ('$in' in ops) return ops.$in!.map(str).includes(value)
      if ('$nin' in ops) return !ops.$nin!.map(str).includes(value)
    }
    return value === str(condition)
  })
}
const chain = (rows: () => unknown) => {
  const query = { select: () => query, lean: () => Promise.resolve(rows()) }
  return query
}

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/logger', () => ({ logger: { info: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/pusher/channels', () => ({
  publishCompanyEvent: mocks.publish,
  companyBranchChannel: (c: string, b: string) => `private-company-${c}-branch-${b}`,
  userChannel: (u: string) => `private-user-${u}`,
}))
vi.mock('@/lib/db/models/AlertSettings', () => ({ AlertSettings: { updateOne: vi.fn() } }))
vi.mock('@/features/alerts/services/alert-settings-service', () => ({ effectiveAlertSettings: mocks.settings, loadAlertSettings: async () => (await mocks.settings()).settings }))
vi.mock('@/features/alerts/rules/task-proposal-rules', () => ({ overdueTasks: (...args: unknown[]) => mocks.rules.atividade_vencida!(...args), unansweredProposals: vi.fn(async () => []) }))
vi.mock('@/features/alerts/rules/lead-rules', () => ({ unassignedLeads: vi.fn(async () => []), stalledLeads: vi.fn(async () => []), leadsWithoutNextAction: vi.fn(async () => []) }))
// Teto pequeno no teste (o real é 5000).
vi.mock('@/features/alerts/rules/types', () => ({ RULE_LIMIT: 3 }))
vi.mock('@/features/alerts/rules/visit-rule', () => ({ overdueVisits: vi.fn(async () => []) }))
vi.mock('@/lib/db/models/Alert', () => ({
  Alert: {
    find: (filter: Record<string, unknown>) => chain(() => mocks.rows.filter((row) => matches(row, filter))),
    bulkWrite: async (ops: Array<{ updateOne: { filter: Record<string, unknown>; update: Record<string, Record<string, unknown>>; upsert?: boolean } }>) => {
      for (const { updateOne } of ops) {
        const row = mocks.rows.find((item) => matches(item, updateOne.filter))
        if (!row) {
          if (updateOne.upsert) mocks.rows.push({ _id: `a${mocks.rows.length}`.padEnd(24, '0'), ...updateOne.update.$setOnInsert } as Row)
          continue
        }
        Object.assign(row, updateOne.update.$set ?? {})
        if (updateOne.update.$push) row.historico = [...row.historico, updateOne.update.$push.historico as Row['historico'][number]]
      }
    },
  },
}))

import { evaluateCompanyAlerts, reconcileAlerts } from '@/features/alerts/services/alert-engine'
import type { AlertOccurrence } from '@/features/alerts/rules/types'

const COMPANY = 'aaaaaaaaaaaaaaaaaaaaaaaa'
const SELLER_A = '111111111111111111111111'
const SELLER_B = '222222222222222222222222'
const BRANCH = '333333333333333333333333'
const TASK = '444444444444444444444444'

const occurrence = (overrides: Partial<AlertOccurrence> = {}): AlertOccurrence => ({
  chave: `${TASK}:2026-11-01`,
  responsavelId: SELLER_A,
  filialId: BRANCH,
  ref: { tipo: 'task', id: TASK, clientId: null, leadId: null },
  titulo: 'Ligar para o cliente',
  porque: 'A tarefa venceu em 01/11.',
  problemaDesde: new Date('2026-11-02T03:00:00Z'),
  ...overrides,
})

beforeEach(() => {
  vi.clearAllMocks()
  mocks.rows = []
})

describe('motor da central de alertas (#166)', () => {
  it('abre um alerta por ocorrência, sem duplicar na reavaliação, com o histórico "Alerta criado" da rotina', async () => {
    const first = await reconcileAlerts(COMPANY, 'atividade_vencida', [occurrence()])
    await reconcileAlerts(COMPANY, 'atividade_vencida', [occurrence()])
    expect(first.criados).toBe(1)
    expect(mocks.rows).toHaveLength(1)
    expect(mocks.rows[0]).toMatchObject({ status: 'aberto', faixa: 'agir_agora', faixaOrdem: 0, titulo: 'Ligar para o cliente' })
    expect(mocks.rows[0]!.historico).toEqual([expect.objectContaining({ tipo: 'criado', porNome: 'Rotina de alertas' })])
  })

  it('fecha sozinho quando o problema some e reabre ("Alerta reaberto") quando a mesma ocorrência volta', async () => {
    await reconcileAlerts(COMPANY, 'atividade_vencida', [occurrence()])
    const closed = await reconcileAlerts(COMPANY, 'atividade_vencida', [])
    expect(closed.fechados).toBe(1)
    expect(mocks.rows[0]!.status).toBe('fechou_sozinho')
    const reopened = await reconcileAlerts(COMPANY, 'atividade_vencida', [occurrence()])
    expect(reopened.reabertos).toBe(1)
    expect(mocks.rows).toHaveLength(1)
    expect(mocks.rows[0]!.status).toBe('aberto')
    expect(mocks.rows[0]!.historico.map((entry) => entry.tipo)).toEqual(['criado', 'fechou_sozinho', 'reaberto'])
  })

  it('resolvido ou ignorado não volta para a mesma ocorrência; ocorrência nova (prazo adiado) abre alerta novo', async () => {
    await reconcileAlerts(COMPANY, 'atividade_vencida', [occurrence()])
    mocks.rows[0]!.status = 'resolvido'
    const again = await reconcileAlerts(COMPANY, 'atividade_vencida', [occurrence()])
    expect(again.criados + again.reabertos).toBe(0)
    expect(mocks.rows[0]!.status).toBe('resolvido')
    await reconcileAlerts(COMPANY, 'atividade_vencida', [occurrence({ chave: `${TASK}:2026-11-05` })])
    expect(mocks.rows).toHaveLength(2)
    expect(mocks.rows[1]!.status).toBe('aberto')
  })

  it('o alerta aberto acompanha o registro: troca de responsável passa o alerta ao novo e avisa os dois', async () => {
    await reconcileAlerts(COMPANY, 'atividade_vencida', [occurrence()])
    const result = await reconcileAlerts(COMPANY, 'atividade_vencida', [occurrence({ responsavelId: SELLER_B })])
    expect(result.atualizados).toBe(1)
    expect(str(mocks.rows[0]!.responsavelId)).toBe(SELLER_B)
    expect([...result.usuarios].sort()).toEqual([SELLER_A, SELLER_B])
  })

  it('regra no teto (RULE_LIMIT) não fecha por ausência: a lista pode estar incompleta', async () => {
    await reconcileAlerts(COMPANY, 'atividade_vencida', [occurrence()])
    const full = Array.from({ length: 3 }, (_, index) => occurrence({ chave: `outra-${index}` }))
    const result = await reconcileAlerts(COMPANY, 'atividade_vencida', full)
    expect(result.fechados).toBe(0)
    expect(mocks.rows[0]!.status).toBe('aberto')
  })

  it('tipo desligado fecha sozinho os alertas abertos dele e publica o evento com payload mínimo', async () => {
    await reconcileAlerts(COMPANY, 'atividade_vencida', [occurrence()])
    mocks.settings.mockResolvedValue({
      settings: Object.fromEntries(['atividade_vencida', 'lead_sem_responsavel', 'proposta_sem_resposta', 'lead_parado', 'visita_atrasada', 'sem_proxima_acao'].map((tipo) => [tipo, { ligado: false, prazo: 1 }])),
      ciclo: { alta: 15, media: 30, baixa: 60, sem_compra: 90 },
    })
    const result = await evaluateCompanyAlerts(COMPANY)
    expect(result.fechados).toBe(1)
    expect(mocks.rows[0]!.status).toBe('fechou_sozinho')
    expect(mocks.publish).toHaveBeenCalledWith(
      expect.objectContaining({ companyId: COMPANY, event: 'alerts-changed', payload: {}, extraChannels: expect.arrayContaining([`private-company-${COMPANY}-branch-${BRANCH}`, `private-user-${SELLER_A}`]) }),
    )
  })
})
