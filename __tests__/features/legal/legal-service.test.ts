import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  latest: vi.fn(),
  findVersion: vi.fn(),
  list: vi.fn(),
  create: vi.fn(),
  users: vi.fn(),
  user: vi.fn(),
  updateUser: vi.fn(),
  recordAudit: vi.fn(),
  publish: vi.fn(),
}))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/LegalVersion', () => ({
  LegalVersion: {
    findOne: (filter?: unknown) => (filter ? { lean: () => mocks.findVersion(filter) } : { sort: () => ({ lean: () => mocks.latest() }) }),
    find: () => ({ sort: () => ({ limit: () => ({ lean: () => mocks.list() }) }) }),
    create: mocks.create,
  },
}))
vi.mock('@/lib/db/models/User', () => ({
  User: {
    find: () => ({ select: () => ({ lean: () => mocks.users() }) }),
    findById: () => ({ select: () => ({ lean: () => mocks.user() }) }),
    updateOne: mocks.updateUser,
  },
}))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/pusher/channels', () => ({ publishToChannels: mocks.publish }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn() }) }))
// ZC-71: o serviço roda pelo módulo `@nandobfer/integracoes/termos`; a central fica em memória com as injeções do CRM.
vi.mock('@/lib/integrations/runtime', () => ({}))

import type { IntegrationDefinition } from '@nandobfer/integracoes'
import { createTestRuntime } from '@nandobfer/integracoes/testing'
import { termosServer } from '@nandobfer/integracoes/termos/server'
import { INTEGRATIONS } from '@/lib/integrations/catalog'
import { TERMOS_MODULE_OPTIONS } from '@/features/legal/services/module'
import { acceptLegal, getMyLegal, publishLegalVersion } from '@/features/legal/services/legal-service'
import { currentLegalVersion, resetLegalVersionCache } from '@/lib/auth/terms'

const PUBLISHER = 'a00000000000000000000001'
const actor = { userId: PUBLISHER, authId: PUBLISHER }
const record = (versao: number, over: Record<string, unknown> = {}) => ({ versao, termosDeUso: `T${versao}`, politicaPrivacidade: `P${versao}`, notas: '', publicadoPor: PUBLISHER, publicadoEm: new Date('2026-11-20T12:00:00Z'), ...over })
const input = { termosDeUso: 'T novo', politicaPrivacidade: 'P novo', notas: 'mudou' }

beforeEach(() => {
  vi.clearAllMocks()
  createTestRuntime({
    integrations: INTEGRATIONS as unknown as IntegrationDefinition[],
    adapters: [termosServer(TERMOS_MODULE_OPTIONS)],
    overrides: {
      audit: async (entry) => void mocks.recordAudit(entry),
      realtime: { trigger: async (channels: string | string[], event: string, payload: unknown) => void mocks.publish(Array.isArray(channels) ? channels : [channels], event, payload) },
    },
  })
  mocks.latest.mockResolvedValue(record(1))
  // A vigente é a primeira da lista (maior versão), como no `legalStore`.
  mocks.list.mockImplementation(async () => {
    const latest = await mocks.latest()
    return latest ? [latest] : []
  })
  mocks.users.mockResolvedValue([{ _id: PUBLISHER, nome: 'Ana' }])
  mocks.create.mockResolvedValue([{}])
  mocks.updateUser.mockResolvedValue({ matchedCount: 1 })
  vi.mocked(currentLegalVersion).mockResolvedValue(1)
})

describe('publicar uma nova versão', () => {
  it('cria a versão seguinte, audita, esquece a versão guardada e avisa o card uma vez', async () => {
    await expect(publishLegalVersion(input, actor)).resolves.toEqual({ versao: 2 })
    expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({ versao: 2, termosDeUso: 'T novo', politicaPrivacidade: 'P novo', notas: 'mudou', publicadoPor: PUBLISHER }))
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'TermosPlataforma', acao: 'PUBLICAR', antes: { versao: 1 }, depois: expect.objectContaining({ versao: 2 }) }))
    expect(resetLegalVersionCache).toHaveBeenCalled()
    expect(mocks.publish).toHaveBeenCalledTimes(1)
    expect(mocks.publish).toHaveBeenCalledWith(['private-integration-termos'], 'legal-published', { versao: 2 })
  })

  it('primeira publicação é a versão 1', async () => {
    mocks.latest.mockResolvedValue(null)
    await expect(publishLegalVersion(input, actor)).resolves.toEqual({ versao: 1 })
  })

  it('textos iguais aos da vigente → 400 sem gravar nem avisar', async () => {
    await expect(publishLegalVersion({ termosDeUso: 'T1', politicaPrivacidade: 'P1', notas: '' }, actor)).rejects.toMatchObject({ status: 400, code: 'LEGAL_UNCHANGED' })
    expect(mocks.create).not.toHaveBeenCalled()
    expect(mocks.publish).not.toHaveBeenCalled()
  })

  it('publicação concorrente (índice único de versão) → 409 sem auditar nem avisar', async () => {
    mocks.create.mockRejectedValue(Object.assign(new Error('E11000'), { code: 11000 }))
    await expect(publishLegalVersion(input, actor)).rejects.toMatchObject({ status: 409, code: 'VERSION_CONFLICT' })
    expect(mocks.recordAudit).not.toHaveBeenCalled()
    expect(mocks.publish).not.toHaveBeenCalled()
  })

  it('lib v0.23.0: base esperada diferente da vigente → 409 LEGAL_BASE_CHANGED sem gravar, auditar nem avisar', async () => {
    await expect(publishLegalVersion(input, actor, { expectedCurrent: 0 })).rejects.toMatchObject({ status: 409, code: 'LEGAL_BASE_CHANGED' })
    expect(mocks.create).not.toHaveBeenCalled()
    expect(mocks.recordAudit).not.toHaveBeenCalled()
    expect(mocks.publish).not.toHaveBeenCalled()
  })

  it('lib v0.23.0: base igual à vigente publica e a origem vai só para a auditoria', async () => {
    await expect(publishLegalVersion(input, actor, { expectedCurrent: 1, audit: { origem: 'agente', canal: 'mcp', sessaoId: 's1' } })).resolves.toEqual({ versao: 2 })
    expect(mocks.create).toHaveBeenCalledWith(expect.not.objectContaining({ origem: expect.anything() }))
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ acao: 'PUBLICAR', depois: expect.objectContaining({ versao: 2, origem: 'agente', canal: 'mcp', sessaoId: 's1' }) }))
  })
})

describe('aceite', () => {
  it('aceita só a versão vigente: grava versão e data/hora do usuário real e audita', async () => {
    vi.mocked(currentLegalVersion).mockResolvedValue(3)
    mocks.user.mockResolvedValue({ aceiteTermos: { versao: 2, aceitoEm: new Date() } })
    const result = await acceptLegal(3, actor)
    expect(result.versao).toBe(3)
    expect(currentLegalVersion).toHaveBeenCalledWith({ fresh: true })
    expect(mocks.updateUser).toHaveBeenCalledWith({ _id: PUBLISHER, ativo: { $ne: false } }, { $set: { aceiteTermos: { versao: 3, aceitoEm: expect.any(Date) } } })
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'Usuario', entidadeId: PUBLISHER, acao: 'ACEITAR', antes: { aceiteTermos: { versao: 2 } } }))
  })

  it('versão desatualizada → 409 LEGAL_VERSION_OUTDATED; perfil inativo → 401; nada é auditado', async () => {
    vi.mocked(currentLegalVersion).mockResolvedValue(3)
    await expect(acceptLegal(2, actor)).rejects.toMatchObject({ status: 409, code: 'LEGAL_VERSION_OUTDATED' })
    mocks.updateUser.mockResolvedValue({ matchedCount: 0 })
    await expect(acceptLegal(3, actor)).rejects.toMatchObject({ status: 401 })
    expect(mocks.recordAudit).not.toHaveBeenCalled()
  })

  it('situação do usuário: aceite necessário só quando a versão aceita não é a vigente', async () => {
    mocks.latest.mockResolvedValue(record(2))
    mocks.user.mockResolvedValue({ aceiteTermos: { versao: 1, aceitoEm: new Date('2026-11-01T10:00:00Z') } })
    expect(await getMyLegal(actor)).toMatchObject({ versaoAceita: 1, aceiteNecessario: true, vigente: { versao: 2, publicadoPorNome: 'Ana' } })
    mocks.user.mockResolvedValue({ aceiteTermos: { versao: 2, aceitoEm: new Date() } })
    expect((await getMyLegal(actor)).aceiteNecessario).toBe(false)
    mocks.latest.mockResolvedValue(null)
    expect(await getMyLegal(actor)).toMatchObject({ vigente: null, aceiteNecessario: false })
  })
})
