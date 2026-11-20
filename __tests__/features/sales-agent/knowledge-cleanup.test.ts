import { beforeEach, describe, expect, it, vi } from 'vitest'

type Row = Record<string, unknown>

const mocks = vi.hoisted(() => ({
  companies: [] as Row[],
  docs: [] as Row[],
  chunks: [] as Row[],
  suggestions: [] as Row[],
  files: [] as Array<{ key: string; size: number; lastModified?: Date }>,
  deleted: [] as string[],
  listFails: null as string | null,
  logError: vi.fn(),
}))

const helpers = vi.hoisted(() => {
  type Row = Record<string, unknown>
  /** Avalia os filtros que a limpeza usa ($lt, $gte, $nin, $nor e igualdade) numa linha em memória. */
  function matches(row: Row, filter: Row): boolean {
    return Object.entries(filter).every(([field, condition]) => {
      if (field === '$nor') return !(condition as Row[]).some((clause) => matches(row, clause))
      const value = row[field]
      if (condition && typeof condition === 'object' && !(condition instanceof Date)) {
        const ops = condition as { $lt?: Date; $gte?: number; $nin?: unknown[] }
        if (ops.$lt !== undefined && !((value as Date) < ops.$lt)) return false
        if (ops.$gte !== undefined && !((value as number) >= ops.$gte)) return false
        if (ops.$nin !== undefined && ops.$nin.some((item) => String(item) === String(value))) return false
        return true
      }
      return String(value) === String(condition)
    })
  }
  const deleteFrom = (rows: () => Row[], set: (rows: Row[]) => void) => vi.fn(async (filter: Row) => {
    const keep = rows().filter((row) => !matches(row, filter))
    const deletedCount = rows().length - keep.length
    set(keep)
    return { deletedCount }
  })
  const lean = (value: () => unknown) => ({ select: () => ({ lean: async () => value() }) })
  return { matches, deleteFrom, lean }
})


vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: mocks.logError }) }))
vi.mock('@/lib/db/models/Company', () => ({ Company: { find: () => helpers.lean(() => mocks.companies) } }))
vi.mock('@/lib/db/models/SalesAgentKnowledgeDocument', () => ({
  SalesAgentKnowledgeDocument: { find: (filter: Row) => helpers.lean(() => mocks.docs.filter((doc) => helpers.matches(doc, filter))) },
}))
vi.mock('@/lib/db/models/SalesAgentKnowledgeChunk', () => ({
  SalesAgentKnowledgeChunk: { deleteMany: helpers.deleteFrom(() => mocks.chunks, (rows) => (mocks.chunks = rows)) },
}))
vi.mock('@/lib/db/models/SalesAgentKnowledgeSuggestion', () => ({
  SalesAgentKnowledgeSuggestion: { deleteMany: helpers.deleteFrom(() => mocks.suggestions, (rows) => (mocks.suggestions = rows)) },
}))
vi.mock('@/lib/storage/s3', () => ({
  listObjectsPage: vi.fn(async (_token: string | null, prefix: string) => {
    if (mocks.listFails && prefix.includes(mocks.listFails)) throw new Error('storage fora do ar')
    return { objects: mocks.files.filter((file) => file.key.startsWith(prefix)), nextToken: null }
  }),
  deleteFiles: vi.fn(async (keys: string[]) => {
    mocks.deleted.push(...keys)
  }),
}))

import { runKnowledgeCleanup } from '@/features/sales-agent/knowledge/cleanup-service'

const NOW = new Date('2026-11-18T04:00:00Z').getTime()
const OLD = new Date(NOW - 2 * 24 * 60 * 60_000)
const RECENT = new Date(NOW - 60 * 60_000)
const A = 'aaaaaaaaaaaaaaaaaaaaaaaa'
const B = 'bbbbbbbbbbbbbbbbbbbbbbbb'
const LIVE = 'd00000000000000000000001'
const GONE = 'd00000000000000000000002'
const key = (company: string, doc: string, versao: number) => `companies/${company}/sales-agent/knowledge/${doc}/${versao}-folheto.pdf`
const run = () => runKnowledgeCleanup({ now: () => NOW })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.companies = [{ _id: A }, { _id: B }]
  mocks.docs = [{ _id: LIVE, companyId: A, leitura: { versao: 2 }, arquivo: { key: key(A, LIVE, 2) } }]
  mocks.chunks = []
  mocks.suggestions = []
  mocks.files = []
  mocks.deleted = []
  mocks.listFails = null
})

describe('limpeza diária da base de conhecimento', () => {
  it('apaga trechos antigos de versão anterior e de documento excluído; a versão atual e os recentes ficam', async () => {
    mocks.chunks = [
      { id: 'atual', companyId: A, documentId: LIVE, versao: 2, createdAt: OLD },
      { id: 'versao-antiga', companyId: A, documentId: LIVE, versao: 1, createdAt: OLD },
      { id: 'excluido', companyId: A, documentId: GONE, versao: 1, createdAt: OLD },
      { id: 'excluido-recente', companyId: A, documentId: GONE, versao: 1, createdAt: RECENT },
      { id: 'versao-nova', companyId: A, documentId: LIVE, versao: 3, createdAt: OLD },
    ]
    expect(await run()).toBe('2 trecho(s), 0 sugestão(ões) e 0 arquivo(s) órfãos apagados')
    expect(mocks.chunks.map((chunk) => chunk.id)).toEqual(['atual', 'excluido-recente', 'versao-nova'])
  })

  it('apaga só sugestões pendentes de documento excluído; aceitas, recusadas e as do documento vivo ficam', async () => {
    mocks.suggestions = [
      { id: 'pendente-excluido', companyId: A, documentId: GONE, estado: 'pendente', createdAt: OLD },
      { id: 'recusada-excluido', companyId: A, documentId: GONE, estado: 'recusada', createdAt: OLD },
      { id: 'pendente-vivo-versao-antiga', companyId: A, documentId: LIVE, estado: 'pendente', versao: 1, createdAt: OLD },
      { id: 'pendente-excluido-recente', companyId: A, documentId: GONE, estado: 'pendente', createdAt: RECENT },
    ]
    await run()
    expect(mocks.suggestions.map((row) => row.id)).toEqual(['recusada-excluido', 'pendente-vivo-versao-antiga', 'pendente-excluido-recente'])
  })

  it('apaga arquivos sem documento ou que não são o atual, com mais de 24 h; o atual, o recente e o sem data ficam', async () => {
    mocks.files = [
      { key: key(A, LIVE, 2), size: 1, lastModified: OLD },
      { key: key(A, LIVE, 1), size: 1, lastModified: OLD },
      { key: key(A, GONE, 1), size: 1, lastModified: OLD },
      { key: key(A, 'd00000000000000000000003', 1), size: 1, lastModified: RECENT },
      { key: key(A, 'd00000000000000000000004', 1), size: 1 },
    ]
    expect(await run()).toBe('0 trecho(s), 0 sugestão(ões) e 2 arquivo(s) órfãos apagados')
    expect(mocks.deleted).toEqual([key(A, LIVE, 1), key(A, GONE, 1)])
  })

  it('cada empresa só olha os próprios dados: o documento de uma não protege nem apaga o da outra', async () => {
    mocks.chunks = [
      { id: 'b-mesmo-id', companyId: B, documentId: LIVE, versao: 2, createdAt: OLD },
      { id: 'a-vivo', companyId: A, documentId: LIVE, versao: 2, createdAt: OLD },
    ]
    mocks.files = [{ key: key(B, LIVE, 2), size: 1, lastModified: OLD }]
    await run()
    // Na empresa B não há documento: o trecho e o arquivo dela são órfãos, mesmo com o id do documento de A.
    expect(mocks.chunks.map((chunk) => chunk.id)).toEqual(['a-vivo'])
    expect(mocks.deleted).toEqual([key(B, LIVE, 2)])
  })

  it('a falha numa empresa não para as outras; a rotina termina com erro e o resumo', async () => {
    mocks.listFails = `companies/${A}/`
    mocks.files = [{ key: key(B, GONE, 1), size: 1, lastModified: OLD }]
    await expect(run()).rejects.toThrow('0 trecho(s), 0 sugestão(ões) e 1 arquivo(s) órfãos apagados; falhou em 1 empresa(s) (ver o log)')
    expect(mocks.deleted).toEqual([key(B, GONE, 1)])
    expect(mocks.logError).toHaveBeenCalledTimes(1)
  })
})
