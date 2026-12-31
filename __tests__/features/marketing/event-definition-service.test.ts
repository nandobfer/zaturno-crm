import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Types } from 'mongoose'

const mocks = vi.hoisted(() => ({
  doc: null as Record<string, unknown> | null,
  create: vi.fn(),
  update: vi.fn(),
  versionCreate: vi.fn(),
  versionUpdate: vi.fn(),
  versions: [] as Array<Record<string, unknown>>,
  colunas: [] as Array<Record<string, unknown>>,
  audit: vi.fn(),
  published: vi.fn(),
  plan: { available: true, reason: null as string | null },
  impedimento: null as string | null,
}))
const chain = (value: unknown) => {
  const query = { sort: () => query, select: () => query, lean: async () => value }
  return query
}

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/transaction', () => ({ inTransaction: (run: (session: unknown) => unknown) => run(undefined) }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn() }) }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.audit }))
vi.mock('@/lib/db/models/User', () => ({ User: { find: () => chain([]) } }))
vi.mock('@/lib/db/models/MarketingEventDefinition', () => ({
  MarketingEventDefinition: { findOne: (filter: { companyId: unknown }) => chain(mocks.doc && String(mocks.doc.companyId) === String(filter.companyId) ? mocks.doc : null), find: () => chain(mocks.doc ? [mocks.doc] : []), create: mocks.create, updateOne: mocks.update },
}))
vi.mock('@/lib/db/models/MarketingEventVersion', () => ({ MarketingEventVersion: { create: mocks.versionCreate, find: () => chain(mocks.versions), findOneAndUpdate: (...args: unknown[]) => chain(mocks.versionUpdate(...args)) } }))
vi.mock('@/features/marketing/services/access', () => ({ assertCanReadSettings: vi.fn(), assertCanConfigureMarketing: vi.fn() }))
vi.mock('@/features/marketing/services/events', () => ({ publishMarketingUpdated: mocks.published }))
vi.mock('@/features/marketing/services/settings-service', () => ({ marketingPlanAvailability: async () => mocks.plan }))
vi.mock('@/features/marketing/conversions/services/availability', () => ({ marketingAvailability: async () => ({ impedimento: mocks.impedimento }) }))
vi.mock('@/features/marketing/conversions/services/event-options-service', async (original) => ({
  ...(await original<object>()),
  loadEventOptions: async () => ({ coluna: mocks.colunas, tipo_compromisso: [] }),
}))

import { createEvent, listEventVersions, listEvents, updateEvent } from '@/features/marketing/conversions/services/event-definition-service'

const COMPANY = '64b000000000000000000001'
const ctx = (companyId = COMPANY) => ({ companyId, auth: { userId: 'u', authId: 'a' } }) as never
const NOW = new Date('2026-12-20T12:00:00Z')
const stored = (extra = {}) => ({ _id: new Types.ObjectId(), companyId: new Types.ObjectId(COMPANY), chave: 'k', nome: 'Qualificado', descricao: '', acontecimento: 'entrada_coluna', referencia: 'col-a', ativo: true, versao: 2, updatedBy: 'u', updatedAt: NOW, ...extra })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.doc = null
  mocks.versions = []
  mocks.colunas = [{ id: 'col-a', nome: 'Qualificados', disponivel: true, motivo: null }]
  mocks.versionUpdate.mockReturnValue(null)
  mocks.plan = { available: true, reason: null }
  mocks.impedimento = null
  mocks.update.mockResolvedValue({ matchedCount: 1 })
})

describe('eventos comerciais', () => {
  it('criar grava a definição com a versão 1, audita e avisa as telas', async () => {
    const event = await createEvent(ctx(), { nome: 'Qualificado', descricao: '', acontecimento: 'entrada_coluna', referencia: 'col-a', ativo: true }, NOW)
    expect(event).toMatchObject({ situacao: 'ativo', referenciaNome: 'Qualificados', versao: 1 })
    expect(mocks.versionCreate.mock.calls[0]![0]).toEqual([expect.objectContaining({ versao: 1, inicio: NOW, fim: null })])
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'MarketingEvento', acao: 'CRIAR', companyId: COMPANY }))
    expect(mocks.published).toHaveBeenCalledWith(COMPANY)
  })

  it('editar encerra a versão anterior no instante em que a nova começa', async () => {
    mocks.doc = stored()
    const event = await updateEvent(ctx(), String(mocks.doc._id), { versao: 2, nome: 'Bom lead' }, NOW)
    expect(event).toMatchObject({ nome: 'Bom lead', versao: 3 })
    expect(mocks.update.mock.calls[0]![0]).toMatchObject({ versao: 2 })
    expect(mocks.versionUpdate.mock.calls[0]!.slice(0, 2)).toEqual([expect.objectContaining({ versao: 2 }), { $set: { fim: NOW } }])
    expect(mocks.versionCreate.mock.calls[0]![0]).toEqual([expect.objectContaining({ versao: 3, nome: 'Bom lead', inicio: NOW })])
  })

  it('versão velha ou disputa na gravação devolve 409; sem mudança, nada é gravado', async () => {
    mocks.doc = stored()
    const id = String(mocks.doc._id)
    await expect(updateEvent(ctx(), id, { versao: 1, ativo: false }, NOW)).rejects.toMatchObject({ status: 409, code: 'MARKETING_EVENT_CONFLICT' })
    await updateEvent(ctx(), id, { versao: 2, nome: 'Qualificado' }, NOW)
    expect(mocks.update).not.toHaveBeenCalled()
    mocks.update.mockResolvedValue({ matchedCount: 0 })
    await expect(updateEvent(ctx(), id, { versao: 2, ativo: false }, NOW)).rejects.toMatchObject({ status: 409 })
    expect(mocks.versionCreate).not.toHaveBeenCalled()
    expect(mocks.audit).not.toHaveBeenCalled()
  })

  it('coluna removida pede atenção e trava a edição, mas não a desativação', async () => {
    mocks.doc = stored({ referencia: 'removida' })
    const id = String(mocks.doc._id)
    expect((await listEvents(ctx())).eventos[0]).toMatchObject({ situacao: 'atencao', referenciaNome: null })
    await expect(updateEvent(ctx(), id, { versao: 2, nome: 'Outro' }, NOW)).rejects.toMatchObject({ status: 422, code: 'MARKETING_EVENT_REFERENCE' })
    expect(await updateEvent(ctx(), id, { versao: 2, ativo: false }, NOW)).toMatchObject({ situacao: 'desativado' })
  })

  it('a versão guarda o nome da coluna da época, mesmo depois de renomear ou remover', async () => {
    mocks.doc = stored()
    const id = String(mocks.doc._id)
    const lastVersion = () => (mocks.versionCreate.mock.calls.at(-1)![0] as Array<Record<string, unknown>>)[0]!
    await updateEvent(ctx(), id, { versao: 2, nome: 'Bom lead' }, NOW)
    const saved = lastVersion()
    expect(saved).toMatchObject({ referencia: 'col-a', referenciaNome: 'Qualificados' })

    for (const colunas of [[{ id: 'col-a', nome: 'Renomeada', disponivel: true, motivo: null }], []]) {
      mocks.colunas = colunas
      mocks.versions = [saved]
      const [version] = await listEventVersions(ctx(), id)
      expect(version).toMatchObject({ referencia: 'col-a', referenciaNome: 'Qualificados', resumo: expect.stringContaining('“Qualificados”') })
    }
    // Desativar com a coluna já removida mantém o último nome conhecido.
    mocks.versionUpdate.mockReturnValue(saved)
    await updateEvent(ctx(), id, { versao: 2, ativo: false }, NOW)
    expect(lastVersion()).toMatchObject({ ativo: false, referenciaNome: 'Qualificados' })
  })

  it('plano sem Marketing não cria, mas deixa desativar; de outra empresa, 404', async () => {
    mocks.plan = { available: false, reason: 'O plano não inclui Marketing.' }
    await expect(createEvent(ctx(), { nome: 'Venda', descricao: '', acontecimento: 'venda', referencia: null, ativo: true }, NOW)).rejects.toMatchObject({ status: 409, code: 'MARKETING_PLAN_UNAVAILABLE' })
    mocks.doc = stored()
    const id = String(mocks.doc._id)
    await expect(updateEvent(ctx(), id, { versao: 2, ativo: false }, NOW)).resolves.toMatchObject({ ativo: false })
    await expect(updateEvent(ctx('64b000000000000000000002'), id, { versao: 2, ativo: false }, NOW)).rejects.toMatchObject({ status: 404 })
  })

  it('Marketing desligado aparece como indisponível, sem perder a configuração', async () => {
    mocks.doc = stored()
    mocks.impedimento = 'marketing_desligado'
    const list = await listEvents(ctx())
    expect(list.indisponivel).toContain('Marketing está desligado')
    expect(list.eventos[0]).toMatchObject({ situacao: 'indisponivel', ativo: true })
  })
})
