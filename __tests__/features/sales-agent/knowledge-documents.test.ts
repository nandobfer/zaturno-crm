import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  docs: [] as Array<Record<string, unknown>>,
  count: 0,
  exists: null as unknown,
  head: { contentLength: 1024 } as { contentLength?: number } | null,
  created: vi.fn(),
  deleteChunks: vi.fn(),
  deleteSuggestions: vi.fn(),
  deleteFiles: vi.fn(async () => undefined),
  recordAudit: vi.fn(),
  publish: vi.fn(),
  after: vi.fn(),
  available: true,
  updated: null as Record<string, unknown> | null,
}))

const chain = (value: () => unknown) => {
  const query = { select: () => query, sort: () => query, limit: () => query, lean: () => Promise.resolve(value()) }
  return query
}

vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/pusher/channels', () => ({ publishCompanyEvent: mocks.publish }))
vi.mock('@/lib/after-response', () => ({ runAfterResponse: mocks.after }))
vi.mock('@/lib/storage/s3', () => ({
  getUploadUrl: vi.fn(async (key: string) => `https://s3.example/${key}?assinada`),
  headFile: vi.fn(async () => mocks.head),
  deleteFiles: mocks.deleteFiles,
}))
vi.mock('@/features/ai/server/settings', () => ({
  loadAiFeature: vi.fn(async () => ({ settings: { enabled: true, provider: 'gemini', model: 'm' } })),
  availabilityOf: vi.fn(async () => (mocks.available ? { available: true, reason: null } : { available: false, reason: 'desligado' })),
}))
vi.mock('@/lib/db/models/SalesAgentKnowledgeDocument', () => ({
  SalesAgentKnowledgeDocument: {
    find: () => chain(() => mocks.docs),
    findOne: (filter: { _id: { toString(): string } }) => chain(() => mocks.docs.find((doc) => String(doc._id) === String(filter._id)) ?? null),
    countDocuments: vi.fn(async () => mocks.count),
    exists: vi.fn(async () => mocks.exists),
    create: mocks.created,
    findOneAndUpdate: (_filter: unknown, update: { $set: Record<string, unknown> }) => chain(() => (mocks.updated = { ...mocks.docs[0], ...update.$set, leitura: (update.$set.leitura as Record<string, unknown>) ?? mocks.docs[0]!.leitura, arquivo: (update.$set.arquivo as Record<string, unknown>) ?? mocks.docs[0]!.arquivo })),
    deleteOne: vi.fn(async () => ({ deletedCount: 1 })),
  },
}))
vi.mock('@/lib/db/models/SalesAgentKnowledgeChunk', () => ({ SalesAgentKnowledgeChunk: { deleteMany: mocks.deleteChunks } }))
vi.mock('@/lib/db/models/SalesAgentKnowledgeSuggestion', () => ({ SalesAgentKnowledgeSuggestion: { deleteMany: mocks.deleteSuggestions, aggregate: vi.fn(async () => []) } }))

import { GET, POST } from '@/app/api/[slug]/settings/sales-agent/knowledge/route'
import { POST as UPLOAD_URL } from '@/app/api/[slug]/settings/sales-agent/knowledge/upload-url/route'
import { DELETE, PATCH } from '@/app/api/[slug]/settings/sales-agent/knowledge/[id]/route'
import { AuthorizationError } from '@/lib/auth/errors'
import { getUploadUrl } from '@/lib/storage/s3'
import { companyCtx, IDS } from '../../helpers/auth'

const DOC_ID = 'aaaaaaaaaaaaaaaaaaaaaaaa'
const base = 'http://x/api/acme/settings/sales-agent/knowledge'
const slug = { params: Promise.resolve({ slug: 'acme' }) }
const withId = { params: Promise.resolve({ slug: 'acme', id: DOC_ID }) }
const json = (url: string, method: string, body?: unknown) => new NextRequest(url, { method, body: body === undefined ? undefined : JSON.stringify(body), headers: { 'content-type': 'application/json' } })
const storedDoc = (patch: Record<string, unknown> = {}) => ({
  _id: DOC_ID,
  companyId: IDS.companyA,
  nome: 'Folheteria Michelin',
  descricao: '',
  ativo: true,
  arquivo: { key: `companies/${IDS.companyA}/sales-agent/knowledge/${DOC_ID}/1-folheto.pdf`, nomeOriginal: 'folheto.pdf', mimeType: 'application/pdf', tamanho: 1024, formato: 'pdf' },
  leitura: { estado: 'pronta', versao: 1, unidadesTotal: 1, unidadesLidas: 1, paginas: 3, erro: null, tentativas: 0, lockedUntil: null, iniciadaEm: null, concluidaEm: null, janelasAnalisadas: 1, sugestoes: 0 },
  enviadoPor: { userId: 'u1', nome: 'Ana' },
  createdAt: new Date('2026-11-16T10:00:00Z'),
  updatedAt: new Date('2026-11-16T10:00:00Z'),
  ...patch,
})

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requireCompany.mockResolvedValue(companyCtx(['admin'], []))
  mocks.docs = []
  mocks.count = 0
  mocks.exists = null
  mocks.head = { contentLength: 1024 }
  mocks.available = true
})

describe('base de conhecimento — documentos (API)', () => {
  it('slug inexistente ou sem acesso → 404; sem sales_agent.configure → 403', async () => {
    mocks.requireCompany.mockRejectedValueOnce(new AuthorizationError(404))
    expect((await GET(json(base, 'GET'), slug)).status).toBe(404)
    mocks.requireCompany.mockResolvedValueOnce(companyCtx(['vendedor'], [IDS.branch1]))
    expect((await GET(json(base, 'GET'), slug)).status).toBe(403)
  })

  it('lista com o status derivado (lendo = Processando, inativo lido = Inativo)', async () => {
    mocks.docs = [storedDoc(), storedDoc({ _id: 'bbbbbbbbbbbbbbbbbbbbbbbb', nome: 'Tabela', ativo: false }), storedDoc({ _id: 'cccccccccccccccccccccccc', nome: 'Novo', leitura: { ...storedDoc().leitura, estado: 'lendo' } })]
    const body = await (await GET(json(base, 'GET'), slug)).json()
    expect(body.data.documentos.map((doc: { status: string }) => doc.status)).toEqual(['ativo', 'inativo', 'processando'])
    expect(body.data.limite).toBe(30)
  })

  it('URL de envio recusa formato, tamanho, o 31º documento, nome repetido e sem a IA de leitura', async () => {
    const upload = (body: Record<string, unknown>) => UPLOAD_URL(json(`${base}/upload-url`, 'POST', { nome: 'Folheto', nomeArquivo: 'folheto.pdf', tamanho: 1000, ...body }), slug)
    const message = async (res: Response) => ((await res.json()) as { error: string }).error
    expect(await message(await upload({ nomeArquivo: 'planilha.xls' }))).toBe('Formato não aceito. Envie PDF, imagem, Word, texto ou planilha.')
    expect(await message(await upload({ tamanho: 51 * 1024 * 1024 }))).toBe('O arquivo passa de 50 MB.')
    mocks.count = 30
    expect(await message(await upload({}))).toBe('A base já tem 30 documentos. Exclua um para adicionar outro.')
    mocks.count = 0
    mocks.exists = { _id: 'x' }
    const taken = await upload({})
    expect(taken.status).toBe(409)
    mocks.exists = null
    mocks.available = false
    expect((await upload({})).status).toBe(409)
    mocks.available = true
    const ok = await (await upload({})).json()
    expect(ok.data).toMatchObject({ mimeType: 'application/pdf' })
    // Tamanho declarado entra na assinatura (STD-038): o storage recusa arquivo de outro tamanho.
    expect(vi.mocked(getUploadUrl)).toHaveBeenLastCalledWith(ok.data.key, 'application/pdf', 120, 'browser', 1000, { signSize: true })
    expect(ok.data.key).toMatch(new RegExp(`^companies/${IDS.companyA}/sales-agent/knowledge/[a-f0-9]{24}/1-folheto\\.pdf$`))
  })

  it('confirma o envio: confere o arquivo no storage, cria em "Processando", audita e começa a leitura', async () => {
    const key = `companies/${IDS.companyA}/sales-agent/knowledge/${DOC_ID}/1-folheto.pdf`
    const res = await POST(json(base, 'POST', { documentId: DOC_ID, key, nome: 'Folheteria Michelin', descricao: '', nomeArquivo: 'folheto.pdf' }), slug)
    expect(res.status).toBe(201)
    expect((await res.json()).data).toMatchObject({ nome: 'Folheteria Michelin', status: 'processando', ativo: true, formato: 'pdf' })
    expect(mocks.created).toHaveBeenCalledWith(expect.objectContaining({ nomeChave: 'folheteria michelin', arquivo: expect.objectContaining({ tamanho: 1024 }) }))
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'BaseConhecimento', acao: 'CRIAR', companyId: IDS.companyA }))
    expect(mocks.publish).toHaveBeenCalledWith(expect.objectContaining({ event: 'sales-agent-knowledge-updated', payload: { documentId: DOC_ID } }))
    expect(mocks.after).toHaveBeenCalledWith('sales-agent-knowledge-read', expect.any(Function))
  })

  it('confirmação reenviada (duplo clique ou nova tentativa) devolve o documento já criado, sem "nome repetido"', async () => {
    const key = `companies/${IDS.companyA}/sales-agent/knowledge/${DOC_ID}/1-folheto.pdf`
    const confirm = () => POST(json(base, 'POST', { documentId: DOC_ID, key, nome: 'Folheteria Michelin', descricao: '', nomeArquivo: 'folheto.pdf' }), slug)
    mocks.docs = [storedDoc({ leitura: { ...storedDoc().leitura, estado: 'lendo' } })]
    mocks.exists = { _id: DOC_ID }
    const res = await confirm()
    expect(res.status).toBe(201)
    expect((await res.json()).data).toMatchObject({ id: DOC_ID, status: 'processando' })
    expect(mocks.created).not.toHaveBeenCalled()
    expect(mocks.recordAudit).not.toHaveBeenCalled()
    expect(mocks.after).not.toHaveBeenCalled()
    // Duas confirmações ao mesmo tempo: a segunda bate no índice único e devolve o documento da primeira.
    mocks.docs = []
    mocks.exists = null
    mocks.created.mockImplementationOnce(async () => {
      mocks.docs = [storedDoc()]
      throw Object.assign(new Error('E11000'), { code: 11000 })
    })
    expect((await (await confirm()).json()).data).toMatchObject({ id: DOC_ID })
    expect(mocks.recordAudit).not.toHaveBeenCalled()
    // Nome tomado por outro documento no meio: continua "nome repetido".
    mocks.docs = []
    mocks.created.mockRejectedValueOnce(Object.assign(new Error('E11000'), { code: 11000 }))
    expect((await confirm()).status).toBe(409)
  })

  it('chave de outra empresa ou arquivo que não chegou ao storage: recusa sem criar', async () => {
    const other = `companies/bbbbbbbbbbbbbbbbbbbbbbbb/sales-agent/knowledge/${DOC_ID}/1-x.pdf`
    expect((await POST(json(base, 'POST', { documentId: DOC_ID, key: other, nome: 'X', nomeArquivo: 'x.pdf' }), slug)).status).toBe(422)
    mocks.head = null
    const key = `companies/${IDS.companyA}/sales-agent/knowledge/${DOC_ID}/1-x.pdf`
    expect((await POST(json(base, 'POST', { documentId: DOC_ID, key, nome: 'X', nomeArquivo: 'x.pdf' }), slug)).status).toBe(422)
    expect(mocks.created).not.toHaveBeenCalled()
  })

  it('trocar o arquivo sobe a versão, lê de novo e apaga só as sugestões pendentes', async () => {
    mocks.docs = [storedDoc()]
    const key = `companies/${IDS.companyA}/sales-agent/knowledge/${DOC_ID}/2-novo.pdf`
    const res = await PATCH(json(`${base}/${DOC_ID}`, 'PATCH', { arquivo: { key, nomeArquivo: 'novo.pdf' } }), withId)
    expect(res.status).toBe(200)
    expect(mocks.updated).toMatchObject({ leitura: expect.objectContaining({ estado: 'pendente', versao: 2 }) })
    expect(mocks.deleteSuggestions).toHaveBeenCalledWith(expect.objectContaining({ estado: 'pendente' }))
    expect(mocks.deleteFiles).toHaveBeenCalledWith([storedDoc().arquivo.key])
    expect(mocks.after).toHaveBeenCalled()
  })

  it('excluir: tira arquivo e trechos, mantém as sugestões decididas e audita; documento de outra empresa = 404', async () => {
    expect((await DELETE(json(`${base}/${DOC_ID}`, 'DELETE'), withId)).status).toBe(404)
    mocks.docs = [storedDoc()]
    expect((await DELETE(json(`${base}/${DOC_ID}`, 'DELETE'), withId)).status).toBe(200)
    expect(mocks.deleteChunks).toHaveBeenCalled()
    expect(mocks.deleteSuggestions).toHaveBeenCalledWith(expect.objectContaining({ estado: 'pendente' }))
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ acao: 'EXCLUIR', entidade: 'BaseConhecimento' }))
  })
})
