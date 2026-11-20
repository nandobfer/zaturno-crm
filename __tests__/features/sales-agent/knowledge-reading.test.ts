import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PDFDocument } from 'pdf-lib'

const mocks = vi.hoisted(() => ({
  doc: null as Record<string, unknown> | null,
  file: Buffer.from(''),
  chunks: [] as Array<Record<string, unknown>>,
  publish: vi.fn(),
  analyze: vi.fn(async () => ({ done: true, count: 2 })),
  available: true,
}))

/** `$set` com caminhos pontuados ("leitura.estado") num objeto em memória. */
function applySet(target: Record<string, unknown>, set: Record<string, unknown>) {
  for (const [path, value] of Object.entries(set)) {
    const keys = path.split('.')
    let node = target
    for (const key of keys.slice(0, -1)) node = node[key] as Record<string, unknown>
    node[keys[keys.length - 1]!] = value
  }
}
const versionOk = (filter: Record<string, unknown>) => mocks.doc && (filter['leitura.versao'] === undefined || (mocks.doc.leitura as { versao: number }).versao === filter['leitura.versao'])
const copy = () => (mocks.doc ? (JSON.parse(JSON.stringify(mocks.doc)) as Record<string, unknown>) : null)

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/pusher/channels', () => ({ publishCompanyEvent: mocks.publish }))
vi.mock('@/lib/storage/s3', () => ({ getFileBuffer: vi.fn(async () => mocks.file) }))
vi.mock('@/features/ai/server/settings', () => ({
  loadAiFeature: vi.fn(async () => ({ settings: { enabled: true, provider: 'gemini', model: 'm', variant: null, temperature: null, maxOutputTokens: null, fallback: null, instructions: 'x', timeoutSeconds: 60 } })),
  availabilityOf: vi.fn(async () => (mocks.available ? { available: true, reason: null } : { available: false, reason: 'off' })),
}))
vi.mock('@/features/sales-agent/knowledge/suggestion-service', () => ({ analyzeKnowledgeDocument: mocks.analyze }))
vi.mock('@/lib/db/models/SalesAgentKnowledgeChunk', () => ({ SalesAgentKnowledgeChunk: { bulkWrite: vi.fn(async (ops: Array<{ updateOne: { update: { $setOnInsert: Record<string, unknown> } } }>) => { for (const op of ops) mocks.chunks.push(op.updateOne.update.$setOnInsert) }) } }))
vi.mock('@/lib/db/models/SalesAgentKnowledgeDocument', () => ({
  SalesAgentKnowledgeDocument: {
    findOneAndUpdate: (_filter: unknown, update: { $set: Record<string, unknown> }) => ({
      lean: async () => {
        const doc = mocks.doc as { leitura: { estado: string; lockedUntil: string | null } } | null
        if (!doc || !['pendente', 'lendo', 'analisando'].includes(doc.leitura.estado) || (doc.leitura.lockedUntil && new Date(doc.leitura.lockedUntil) > new Date())) return null
        applySet(mocks.doc!, update.$set)
        return copy()
      },
    }),
    updateOne: vi.fn(async (filter: Record<string, unknown>, update: { $set: Record<string, unknown> }) => {
      if (!versionOk(filter)) return { matchedCount: 0, modifiedCount: 0 }
      applySet(mocks.doc!, update.$set)
      return { matchedCount: 1, modifiedCount: 1 }
    }),
    findOne: (filter: Record<string, unknown>) => ({ lean: async () => (versionOk(filter) ? copy() : null) }),
  },
}))

import { cleanMarkdown, runKnowledgeReading, type ReadingDeps } from '@/features/sales-agent/knowledge/reading-service'
import { KNOWLEDGE_MESSAGES } from '@/features/sales-agent/knowledge/constants'
import { decodeCsv, extractSheet, KnowledgeReadError } from '@/features/sales-agent/knowledge/extract'

const COMPANY = 'aaaaaaaaaaaaaaaaaaaaaaaa'
const DOC = 'bbbbbbbbbbbbbbbbbbbbbbbb'
const document = (formato: string, mimeType: string) => ({
  _id: DOC,
  companyId: COMPANY,
  nome: 'Folheto',
  ativo: true,
  arquivo: { key: 'k', nomeOriginal: 'f', mimeType, tamanho: 10, formato },
  leitura: { estado: 'pendente', versao: 1, unidadesTotal: 0, unidadesLidas: 0, paginas: null, erro: null, tentativas: 0, lockedUntil: null, iniciadaEm: null, concluidaEm: null, janelasAnalisadas: 0, sugestoes: 0 },
})

async function pdf(pages: number): Promise<Buffer> {
  const doc = await PDFDocument.create()
  for (let index = 0; index < pages; index += 1) doc.addPage([200, 200])
  return Buffer.from(await doc.save())
}

const deps = (transcribe: ReadingDeps['transcribe']): ReadingDeps => ({ now: () => Date.now(), transcribe })
const leitura = () => (mocks.doc as { leitura: Record<string, unknown> }).leitura

beforeEach(() => {
  vi.clearAllMocks()
  mocks.analyze.mockImplementation(async () => ({ done: true, count: 2 }))
  mocks.chunks = []
  mocks.available = true
})

describe('leitura dos documentos da base (sem fila nem worker)', () => {
  it('texto vira trechos sem IA, gera sugestões e fica pronto, com o aviso de documento lido', async () => {
    mocks.doc = document('txt', 'text/plain')
    mocks.file = Buffer.from('﻿X Multi Z: pneu rodoviário.\n\nX Works: misto.')
    const transcribe = vi.fn()
    await runKnowledgeReading({ documentId: DOC }, deps(transcribe))
    expect(transcribe).not.toHaveBeenCalled()
    expect(mocks.chunks.map((chunk) => chunk.texto)).toEqual(['X Multi Z: pneu rodoviário.\n\nX Works: misto.'])
    expect(leitura()).toMatchObject({ estado: 'pronta', sugestoes: 2, lockedUntil: null })
    expect(mocks.publish).toHaveBeenLastCalledWith(expect.objectContaining({ payload: { documentId: DOC, lido: true } }))
  })

  it('PDF em lotes de 10 páginas, com a página de origem de cada trecho', async () => {
    mocks.doc = document('pdf', 'application/pdf')
    mocks.file = await pdf(12)
    const transcribe = vi.fn(async (input: { prompt: string }) => ({ ok: true as const, text: input.prompt.includes('páginas 1 a 10') ? '<<<PÁGINA 1>>>\nCapa\n<<<PÁGINA 2>>>\nX Multi Z' : '```markdown\n<<<PÁGINA 11>>>\nTabela\n```' }))
    await runKnowledgeReading({ documentId: DOC }, deps(transcribe))
    expect(transcribe).toHaveBeenCalledTimes(2)
    expect(mocks.chunks.map((chunk) => [chunk.origem, chunk.texto])).toEqual([['Página 1', 'Capa'], ['Página 2', 'X Multi Z'], ['Página 11', 'Tabela']])
    expect(leitura()).toMatchObject({ estado: 'pronta', paginas: 12, unidadesTotal: 2, unidadesLidas: 2 })
  })

  it('PDF acima de 200 páginas: erro na leitura com a mensagem do limite, sem chamar a IA', async () => {
    mocks.doc = document('pdf', 'application/pdf')
    mocks.file = await pdf(201)
    const transcribe = vi.fn()
    await runKnowledgeReading({ documentId: DOC }, deps(transcribe))
    expect(transcribe).not.toHaveBeenCalled()
    expect(leitura()).toMatchObject({ estado: 'erro', erro: KNOWLEDGE_MESSAGES.tooManyPages(201) })
  })

  it('arquivo corrompido: "Não foi possível ler este arquivo…"', async () => {
    mocks.doc = document('pdf', 'application/pdf')
    mocks.file = Buffer.from('isto não é um PDF')
    await runKnowledgeReading({ documentId: DOC }, deps(vi.fn()))
    expect(leitura()).toMatchObject({ estado: 'erro', erro: KNOWLEDGE_MESSAGES.readError })
  })

  it('lote que falha na IA: espera e tenta de novo; na terceira falha seguida vira erro com o motivo do provedor (retomável)', async () => {
    mocks.doc = document('imagem', 'image/png')
    mocks.file = Buffer.from([1, 2, 3])
    const transcribe = vi.fn(async () => ({ ok: false as const, error: 'Limite de uso do provedor de IA atingido' }))
    await runKnowledgeReading({ documentId: DOC }, deps(transcribe))
    expect(leitura()).toMatchObject({ estado: 'lendo', tentativas: 1 })
    expect(leitura().lockedUntil).not.toBeNull()
    for (let attempt = 0; attempt < 2; attempt += 1) {
      ;(leitura() as { lockedUntil: unknown }).lockedUntil = null
      await runKnowledgeReading({}, deps(transcribe))
    }
    expect(leitura()).toMatchObject({ estado: 'erro', erro: KNOWLEDGE_MESSAGES.aiFailed('Limite de uso do provedor de IA atingido') })
    expect(leitura().erro).toContain('Limite de uso do provedor de IA atingido')
    expect(transcribe).toHaveBeenCalledTimes(3)
  })

  it('análise que falha na IA não fica "pronta" sem sugestões: tenta de novo e, na terceira falha, vira erro com o motivo', async () => {
    mocks.doc = document('txt', 'text/plain')
    mocks.file = Buffer.from('X Multi Z: pneu rodoviário.')
    mocks.analyze.mockResolvedValue({ done: false, count: 0, error: 'Limite de uso do provedor de IA atingido' } as never)
    await runKnowledgeReading({ documentId: DOC }, deps(vi.fn()))
    expect(leitura()).toMatchObject({ estado: 'analisando', tentativas: 1 })
    expect(leitura().lockedUntil).not.toBeNull()
    for (let attempt = 0; attempt < 2; attempt += 1) {
      ;(leitura() as { lockedUntil: unknown }).lockedUntil = null
      await runKnowledgeReading({}, deps(vi.fn()))
    }
    expect(leitura()).toMatchObject({ estado: 'erro', erro: KNOWLEDGE_MESSAGES.aiFailed('Limite de uso do provedor de IA atingido') })
    expect(mocks.analyze).toHaveBeenCalledTimes(3)
  })

  it('arquivo trocado no meio da leitura: o resultado da versão antiga é descartado', async () => {
    mocks.doc = document('imagem', 'image/png')
    mocks.file = Buffer.from([1])
    const transcribe = vi.fn(async () => {
      ;(leitura() as { versao: number }).versao = 2
      return { ok: true as const, text: 'Texto antigo' }
    })
    await runKnowledgeReading({ documentId: DOC }, deps(transcribe))
    expect(leitura()).toMatchObject({ versao: 2, unidadesLidas: 0 })
    expect(mocks.analyze).not.toHaveBeenCalled()
  })

  it('tira a cerca de código que o modelo põe em volta do Markdown', () => {
    expect(cleanMarkdown('```markdown\n# Título\n```')).toBe('# Título')
  })

  it('planilha (CSV): cada linha com o cabeçalho; acima de 5.000 linhas, o limite', async () => {
    const { chunks, rows } = await extractSheet(Buffer.from('Modelo,Aplicação\nX Multi Z,Rodoviário\nX Works,Misto'), { csv: true })
    expect(rows).toBe(2)
    expect(chunks[0]!.texto).toBe('Modelo: X Multi Z | Aplicação: Rodoviário\nModelo: X Works | Aplicação: Misto')
    const big = ['Modelo', ...Array.from({ length: 5001 }, (_, index) => `M${index}`)].join('\n')
    const error = await extractSheet(Buffer.from(big), { csv: true }).catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(KnowledgeReadError)
    expect((error as Error).message).toBe(KNOWLEDGE_MESSAGES.tooManyRows(5001))
    // CSV do Excel no Windows (Windows-1252) também sai com os acentos certos.
    expect(decodeCsv(Buffer.from([0x41, 0x70, 0x6c, 0x69, 0x63, 0x61, 0xe7, 0xe3, 0x6f]))).toBe('Aplicação')
  })
})
