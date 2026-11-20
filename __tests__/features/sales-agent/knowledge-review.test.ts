import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  suggestions: [] as Array<Record<string, unknown>>,
  product: null as Record<string, unknown> | null,
  productUpdate: { modifiedCount: 1 },
  cardUpsert: { upsertedCount: 1, upsertedId: 'card1' },
  fields: [] as Array<Record<string, unknown>>,
  suggestionUpdate: vi.fn(async () => ({})),
  productUpdateOne: vi.fn(),
  cardUpdateOne: vi.fn(),
  createCustomField: vi.fn(),
  updateCustomField: vi.fn(),
  recordAudit: vi.fn(),
}))

const chain = (value: () => unknown) => {
  const query = { select: () => query, sort: () => query, limit: () => query, lean: () => Promise.resolve(value()) }
  return query
}

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/pusher/channels', () => ({ publishCompanyEvent: vi.fn() }))
vi.mock('@/features/products/services/catalog-events', () => ({ publishCatalogEvent: vi.fn() }))
vi.mock('@/lib/db/models/SalesAgentSettings', () => ({ SalesAgentSettings: { findOne: () => chain(() => ({ ativo: true, conhecimento: { familiaAtributo: 'linha' } })) } }))
vi.mock('@/lib/db/models/CustomField', () => ({ CustomField: { find: () => chain(() => mocks.fields) } }))
vi.mock('@/features/custom-fields/services/custom-field-service', () => ({
  toCustomFieldDto: (field: Record<string, unknown>) => ({ ...field, id: field.chave }),
  createCustomField: mocks.createCustomField,
  updateCustomField: mocks.updateCustomField,
}))
vi.mock('@/lib/db/models/SalesAgentKnowledgeSuggestion', () => ({
  SalesAgentKnowledgeSuggestion: { find: () => chain(() => mocks.suggestions), updateOne: mocks.suggestionUpdate, updateMany: vi.fn() },
}))
vi.mock('@/lib/db/models/SalesAgentKnowledgeDocument', () => ({ SalesAgentKnowledgeDocument: {} }))
vi.mock('@/lib/db/models/Product', () => ({ Product: { findOne: () => chain(() => mocks.product), updateOne: (...args: unknown[]) => (mocks.productUpdateOne(...args), Promise.resolve(mocks.productUpdate)) } }))
vi.mock('@/lib/db/models/SalesAgentCard', () => ({ SalesAgentCard: { updateOne: (...args: unknown[]) => (mocks.cardUpdateOne(...args), Promise.resolve(mocks.cardUpsert)) } }))

import { decideKnowledgeSuggestions } from '@/features/sales-agent/knowledge/review-service'
import { DomainError } from '@/lib/auth/company-route'
import { buildAuthContext, buildCompanyContext } from '@/lib/auth/context'
import { companyCtx, IDS, makeCompany, makeRoleRow, makeUser, vinculo } from '../../helpers/auth'

const S1 = '111111111111111111111aaa'
const P1 = '222222222222222222222aaa'
const field = (chave: string, rotulo: string, tipo: string, opcoes: string[] = []) => ({ chave, rotulo, tipo, opcoes, interno: false, permissao: null, entidade: 'produtos' })
const suggestion = (patch: Record<string, unknown>) => ({ _id: S1, companyId: IDS.companyA, documentId: 'd1', estado: 'pendente', dados: {}, trecho: '', familia: null, productId: null, atributoChave: null, atributoRotulo: null, valor: null, ...patch })
/** Configura o agente (todas as filiais), mas não gerencia Configurações › Produtos. */
function agentOnlyCtx() {
  const role = makeRoleRow('configura-agente', { permissoes: ['sales_agent.configure'], escopos: [] })
  return buildCompanyContext(buildAuthContext(makeUser([], [vinculo(IDS.companyA, [])], { cargos: [role] })), makeCompany())!
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.fields = [field('linha', 'Linha', 'lista', ['Carga']), field('aplicacao', 'Aplicação', 'lista', ['Rodoviário'])]
  mocks.product = { _id: P1, nome: 'Pneu X', campos: {} }
  mocks.productUpdate = { modifiedCount: 1 }
  mocks.cardUpsert = { upsertedCount: 1, upsertedId: 'card1' }
})

describe('revisão das sugestões da base de conhecimento', () => {
  it('valor aceito vai ao cadastro do produto só se o campo continua vazio', async () => {
    mocks.suggestions = [suggestion({ tipo: 'valor', productId: P1, atributoChave: 'aplicacao', atributoRotulo: 'Aplicação', valor: 'rodoviário' })]
    const result = await decideKnowledgeSuggestions(companyCtx(['admin'], []), { ids: [S1], decisao: 'aceitar' })
    expect(result).toEqual({ aceitas: 1, recusadas: 0, falhas: [] })
    expect(mocks.productUpdateOne).toHaveBeenCalledWith(expect.objectContaining({ $or: expect.any(Array) }), { $set: expect.objectContaining({ 'campos.aplicacao': 'Rodoviário' }) })
    expect(mocks.suggestionUpdate).toHaveBeenCalledWith(expect.anything(), { $set: expect.objectContaining({ estado: 'aceita' }) })
  })

  it('preenchido à mão depois da sugestão: "Já preenchido", nada é sobrescrito', async () => {
    mocks.suggestions = [suggestion({ tipo: 'valor', productId: P1, atributoChave: 'aplicacao', atributoRotulo: 'Aplicação', valor: 'Rodoviário' })]
    mocks.product = { _id: P1, nome: 'Pneu X', campos: { aplicacao: 'Misto' } }
    const result = await decideKnowledgeSuggestions(companyCtx(['admin'], []), { ids: [S1], decisao: 'aceitar' })
    expect(result.falhas).toEqual([{ id: S1, motivo: 'Já preenchido' }])
    expect(mocks.productUpdateOne).not.toHaveBeenCalled()
    // Corrida: ficou preenchido entre a leitura e a gravação.
    mocks.product = { _id: P1, nome: 'Pneu X', campos: {} }
    mocks.productUpdate = { modifiedCount: 0 }
    expect((await decideKnowledgeSuggestions(companyCtx(['admin'], []), { ids: [S1], decisao: 'aceitar' })).falhas).toEqual([{ id: S1, motivo: 'Já preenchido' }])
  })

  it('valor de atributo novo ainda não aceito espera por ele', async () => {
    mocks.suggestions = [suggestion({ tipo: 'valor', productId: P1, atributoChave: null, atributoRotulo: 'Tipo de piso', valor: 'Liso' })]
    const result = await decideKnowledgeSuggestions(companyCtx(['admin'], []), { ids: [S1], decisao: 'aceitar' })
    expect(result.falhas).toEqual([{ id: S1, motivo: 'Aceite o atributo novo antes dos valores dele' }])
  })

  it('famílias, atributos e valores exigem gerenciar Configurações › Produtos (403), como "Nova família"', async () => {
    for (const row of [suggestion({ tipo: 'atributo', atributoRotulo: 'Tipo de piso', dados: { tipo: 'lista', opcoes: ['Liso'] } }), suggestion({ tipo: 'familia', familia: 'Recapagem' })]) {
      mocks.suggestions = [row]
      const error = await decideKnowledgeSuggestions(agentOnlyCtx(), { ids: [S1], decisao: 'aceitar' }).catch((caught: unknown) => caught)
      expect(error).toBeInstanceOf(DomainError)
      expect((error as DomainError).status).toBe(403)
      expect((error as DomainError).message).toBe('Para decidir famílias e atributos, é preciso gerenciar Configurações › Produtos.')
    }
    expect(mocks.updateCustomField).not.toHaveBeenCalled()
    mocks.updateCustomField.mockResolvedValue(field('linha', 'Linha', 'lista', ['Carga', 'Recapagem']))
    expect((await decideKnowledgeSuggestions(companyCtx(['admin'], []), { ids: [S1], decisao: 'aceitar' })).aceitas).toBe(1)
    expect(mocks.updateCustomField).toHaveBeenCalledWith(expect.anything(), 'linha', { opcoes: ['Carga', 'Recapagem'] }, ['produtos'])
  })

  it('ficha aceita entra inativa, com o selo, e nunca troca ficha existente', async () => {
    mocks.suggestions = [suggestion({ tipo: 'ficha', familia: 'Carga', dados: { paraQueServe: 'Rodar carregado', diferenciais: ['Durável'] } })]
    const ctx = companyCtx(['admin'], [])
    expect((await decideKnowledgeSuggestions(ctx, { ids: [S1], decisao: 'aceitar', ficha: { paraQueServe: 'Editada', quandoIndicar: '', quandoNaoIndicar: '', diferenciais: [], faq: [], familiaSuperior: null, ativa: true } })).aceitas).toBe(1)
    expect(mocks.cardUpdateOne).toHaveBeenCalledWith(expect.objectContaining({ familia: 'Carga' }), { $setOnInsert: expect.objectContaining({ paraQueServe: 'Editada', ativa: false, sugeridaPorIa: true }) }, { upsert: true })
    mocks.cardUpsert = { upsertedCount: 0, upsertedId: '' }
    expect((await decideKnowledgeSuggestions(ctx, { ids: [S1], decisao: 'aceitar' })).falhas[0]!.motivo).toMatch(/^Já preenchido/)
  })

  it('recusada fica recusada (a impressão digital impede que volte)', async () => {
    mocks.suggestions = [suggestion({ tipo: 'familia', familia: 'Recapagem' })]
    const result = await decideKnowledgeSuggestions(companyCtx(['admin'], []), { ids: [S1], decisao: 'recusar' })
    expect(result).toEqual({ aceitas: 0, recusadas: 1, falhas: [] })
    expect(mocks.suggestionUpdate).toHaveBeenCalledWith(expect.anything(), { $set: expect.objectContaining({ estado: 'recusada' }) })
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'BaseConhecimento', acao: 'RECUSAR' }))
  })
})
