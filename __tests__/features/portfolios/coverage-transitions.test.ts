import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Types } from 'mongoose'
import { findChain, matchesFilter } from '../../helpers/mongo-filter'

const mocks = vi.hoisted(() => ({
  coverages: [] as Array<Record<string, unknown>>,
  clients: [] as Array<Record<string, unknown>>,
  conversations: [] as Array<Record<string, unknown>>,
  handOver: vi.fn(),
  reassign: vi.fn(),
  audit: vi.fn(),
}))

function setPath(doc: Record<string, unknown>, path: string, value: unknown) {
  const keys = path.split('.')
  let target = doc
  for (const key of keys.slice(0, -1)) target = (target[key] ??= {}) as Record<string, unknown>
  target[keys.at(-1)!] = value
}

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }), logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.audit }))
vi.mock('@/lib/after-response', () => ({ runAfterResponse: vi.fn() }))
vi.mock('@/lib/auth/coverage-scope', () => ({ clearCoverageScopeCache: vi.fn() }))
vi.mock('@/lib/db/models/PortfolioCoverage', () => ({
  PortfolioCoverage: {
    find: (filter: Record<string, unknown>) => findChain(() => mocks.coverages, filter),
    findOne: (filter: Record<string, unknown>) => {
      const chain = { select: () => chain, lean: async () => mocks.coverages.find((row) => matchesFilter(row, filter)) ?? null }
      return chain
    },
    updateOne: async (filter: Record<string, unknown>, update: { $set: Record<string, unknown> }) => {
      const row = mocks.coverages.find((item) => matchesFilter(item, filter))
      if (!row) return { modifiedCount: 0 }
      for (const [key, value] of Object.entries(update.$set)) setPath(row, key, value)
      return { modifiedCount: 1 }
    },
  },
}))
vi.mock('@/lib/db/models/Client', () => ({ Client: { find: (filter: Record<string, unknown>) => findChain(() => mocks.clients, filter) } }))
vi.mock('@/lib/db/models/Conversation', () => ({ Conversation: { find: (filter: Record<string, unknown>) => findChain(() => mocks.conversations, filter) } }))
vi.mock('@/features/conversations/services/conversation-transfer', () => ({ handOverConversation: mocks.handOver }))
vi.mock('@/features/conversations/services/portfolio-effects', () => ({ reassignOpenLeads: mocks.reassign }))
vi.mock('@/features/conversations/services/seller-eligibility', () => ({
  eligibleSellerScope: vi.fn(async () => 'global'),
  scopeCoversBranch: () => true,
}))
vi.mock('@/features/portfolios/services/events', () => ({ publishPortfoliosChanged: vi.fn() }))
vi.mock('@/features/users/services/company-members', () => ({ listCompanyMembers: vi.fn(async () => []) }))

import { runCoverageTransitions } from '@/features/portfolios/services/coverage-service'

const COMPANY = 'aaaaaaaaaaaaaaaaaaaaaaaa'
const JOAO = 'a1a1a1a1a1a1a1a1a1a1a1a1'
const ANA = 'b2b2b2b2b2b2b2b2b2b2b2b2'
const id = (n: number) => new Types.ObjectId(n.toString(16).padStart(24, '0'))
const NOW = new Date('2026-10-31T03:05:00Z')

function coverage(n: number, transicoes: Record<string, unknown>) {
  return { _id: id(900 + n), companyId: new Types.ObjectId(COMPANY), titularId: new Types.ObjectId(JOAO), provisorioId: new Types.ObjectId(ANA), inicio: '2026-10-20', fim: '2026-10-30', encerradaEm: null, transicoes }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.clients = Array.from({ length: 3 }, (_, index) => ({ _id: id(index + 1), companyId: new Types.ObjectId(COMPANY), vendedorId: new Types.ObjectId(JOAO), filialId: null }))
  mocks.conversations = mocks.clients.map((client, index) => ({ _id: id(100 + index), companyId: new Types.ObjectId(COMPANY), clientId: client._id, responsavelId: new Types.ObjectId(ANA) }))
  mocks.coverages = [coverage(1, { iniciadaEm: new Date('2026-10-20'), inicioTentadoEm: new Date('2026-10-20'), finalizadaEm: null })]
  mocks.reassign.mockResolvedValue(0)
})

describe('transições da cobertura (issue #88, regressão F1)', () => {
  it('falha no meio do fim: a cobertura fica pendente (sem finalizadaEm) e a próxima execução devolve o que faltou', async () => {
    mocks.handOver.mockResolvedValueOnce(true).mockRejectedValueOnce(new Error('pusher fora')).mockResolvedValue(true)
    const first = await runCoverageTransitions(NOW)
    expect(first).toContain('pendentes: 1')
    expect(mocks.handOver).toHaveBeenCalledTimes(3)
    expect((mocks.coverages[0]!.transicoes as Record<string, unknown>).finalizadaEm).toBeNull()

    mocks.handOver.mockClear()
    const second = await runCoverageTransitions(NOW)
    expect(second).toContain('finalizadas: 1')
    expect(mocks.handOver).toHaveBeenCalledTimes(3)
    expect((mocks.coverages[0]!.transicoes as Record<string, unknown>).finalizadaEm).toBeInstanceOf(Date)
  })

  it('erro numa cobertura não aborta as outras da execução', async () => {
    mocks.coverages = [coverage(1, { iniciadaEm: new Date('2026-10-20'), finalizadaEm: null }), coverage(2, { iniciadaEm: new Date('2026-10-20'), finalizadaEm: null })]
    let calls = 0
    mocks.reassign.mockImplementation(async () => {
      calls += 1
      if (calls === 1) throw new Error('mongo fora')
      return 0
    })
    mocks.handOver.mockResolvedValue(true)
    const result = await runCoverageTransitions(NOW)
    expect(result).toBe('Coberturas iniciadas: 0; finalizadas: 1; pendentes: 1')
  })

  it('início que não terminou ainda é devolvido no fim (inicioTentadoEm)', async () => {
    mocks.coverages = [coverage(1, { iniciadaEm: null, inicioTentadoEm: new Date('2026-10-20'), finalizadaEm: null })]
    mocks.handOver.mockResolvedValue(true)
    expect(await runCoverageTransitions(NOW)).toContain('finalizadas: 1')
  })
})
