import { randomBytes } from 'crypto'
import { beforeEach, describe, expect, it, vi } from 'vitest'

type Key = { id: string; name: string; secret: unknown; createdAt: Date; updatedAt: Date }
type Doc = { integrationId: string; apiKeys?: Key[]; activeApiKeyId?: string | null; secretValues?: Record<string, unknown> } | null

/** Documento da integração em memória: aplica o subconjunto de `$push`/`$set`/`$pull` usado pelo serviço. */
const state = vi.hoisted(() => ({ doc: null as Doc, envKey: false }))
const mocks = vi.hoisted(() => ({
  recordAudit: vi.fn(async () => undefined),
  publish: vi.fn(async () => undefined),
  after: vi.fn(),
  clearCatalog: vi.fn(),
  invalidate: vi.fn(),
}))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit, AcaoAuditoria: { CRIAR: 'CRIAR', ATUALIZAR: 'ATUALIZAR', EXCLUIR: 'EXCLUIR' } }))
vi.mock('@/lib/pusher/channels', () => ({ integrationChannel: (id: string) => `private-integration-${id}`, publishToChannels: mocks.publish }))
vi.mock('@/lib/after-response', () => ({ runAfterResponse: mocks.after }))
vi.mock('@/lib/ai/catalog', () => ({ clearAiCatalogCache: mocks.clearCatalog }))
vi.mock('@/lib/integrations/store', () => ({ invalidateStoredIntegrations: mocks.invalidate }))
vi.mock('@/lib/integrations/config', () => ({ getIntegration: vi.fn(async () => ({ secretSources: { apiKey: state.envKey ? 'env' : 'none' } })) }))
vi.mock('@/lib/db/models/Integration', () => {
  function Integration(this: { set: () => void; save: () => Promise<void> }, init: { integrationId: string }) {
    this.set = () => undefined
    this.save = async () => {
      state.doc = { integrationId: init.integrationId }
    }
  }
  Object.assign(Integration, {
    findOne: () => ({ select: () => ({ lean: async () => (state.doc ? structuredClone(state.doc) : null) }) }),
    exists: async () => state.doc !== null,
    updateOne: vi.fn(async (filter: { 'apiKeys.id'?: string }, update: Record<string, Record<string, unknown>>) => {
      const doc = state.doc!
      if (update.$push?.apiKeys) doc.apiKeys = [...(doc.apiKeys ?? []), update.$push.apiKeys as Key]
      if (update.$pull?.apiKeys) doc.apiKeys = (doc.apiKeys ?? []).filter((key) => key.id !== (update.$pull!.apiKeys as { id: string }).id)
      if (update.$unset?.['secretValues.apiKey'] !== undefined && doc.secretValues) delete doc.secretValues.apiKey
      for (const [path, value] of Object.entries(update.$set ?? {})) {
        if (path === 'activeApiKeyId') doc.activeApiKeyId = value as string | null
        else if (path.startsWith('apiKeys.$.')) {
          const target = doc.apiKeys!.find((key) => key.id === filter['apiKeys.id'])!
          ;(target as Record<string, unknown>)[path.slice('apiKeys.$.'.length)] = value
        }
      }
      return {}
    }),
  })
  return { Integration }
})

import { DomainError } from '@/lib/auth/company-route'
import { activateAiApiKey, createAiApiKey, keyRingProvider, listAiApiKeys, removeAiApiKey, updateAiApiKey } from '@/features/ai/server/api-keys'
import { Integration } from '@/lib/db/models/Integration'

const actor = { userId: 'u1', authId: 'user_1' }

beforeEach(() => {
  vi.clearAllMocks()
  state.doc = null
  state.envKey = false
  process.env.INTEGRATIONS_ENCRYPTION_KEY = randomBytes(32).toString('base64')
})

describe('chaveiro dos provedores de IA', () => {
  it('a primeira chave já entra em uso; a segunda não troca a em uso', async () => {
    const first = await createAiApiKey('openai', { name: 'Principal', secret: 'sk-1' }, actor)
    expect(first.keys).toEqual([expect.objectContaining({ name: 'Principal', active: true })])
    const second = await createAiApiKey('openai', { name: 'Reserva', secret: 'sk-2' }, actor)
    expect(second.keys.map((key) => [key.name, key.active])).toEqual([['Principal', true], ['Reserva', false]])
  })

  it('nunca devolve o segredo e a auditoria só diz que ele foi definido', async () => {
    const ring = await createAiApiKey('openai', { name: 'Principal', secret: 'sk-segredo' }, actor)
    expect(JSON.stringify(ring)).not.toContain('sk-segredo')
    expect(JSON.stringify(mocks.recordAudit.mock.calls)).not.toContain('sk-segredo')
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'ChaveApiIA', acao: 'CRIAR', depois: expect.objectContaining({ segredo: '(definido)' }) }))
    expect(JSON.stringify((state.doc!.apiKeys![0]!).secret)).not.toContain('sk-segredo')
  })

  it('nome repetido no mesmo provedor responde 409', async () => {
    await createAiApiKey('openai', { name: 'Principal', secret: 'sk-1' }, actor)
    const error = await createAiApiKey('openai', { name: ' principal ', secret: 'sk-2' }, actor).catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(DomainError)
    expect((error as DomainError).code).toBe('AI_API_KEY_NAME_TAKEN')
  })

  it('usar outra chave troca a em uso, audita, testa o provedor depois da resposta e avisa em tempo real só com o provedor', async () => {
    await createAiApiKey('openai', { name: 'Principal', secret: 'sk-1' }, actor)
    const { keys } = await createAiApiKey('openai', { name: 'Reserva', secret: 'sk-2' }, actor)
    mocks.after.mockClear()
    const ring = await activateAiApiKey('openai', keys.find((key) => key.name === 'Reserva')!.id, actor)
    expect(ring.keys[0]).toMatchObject({ name: 'Reserva', active: true })
    expect(mocks.recordAudit).toHaveBeenLastCalledWith(expect.objectContaining({ acao: 'ATUALIZAR', antes: { provider: 'openai', emUso: 'Principal' }, depois: { provider: 'openai', emUso: 'Reserva' } }))
    expect(mocks.clearCatalog).toHaveBeenCalled()
    expect(mocks.after).toHaveBeenCalledTimes(1)
    expect(mocks.publish).toHaveBeenLastCalledWith(['private-integration-ai_openai'], 'ai-provider-keys-updated', { provider: 'openai' })
  })

  it('a chave em uso só sai quando é a única (409 com outras cadastradas)', async () => {
    const { keys } = await createAiApiKey('openai', { name: 'Principal', secret: 'sk-1' }, actor)
    await createAiApiKey('openai', { name: 'Reserva', secret: 'sk-2' }, actor)
    const error = await removeAiApiKey('openai', keys[0]!.id, actor).catch((caught: unknown) => caught)
    expect((error as DomainError).code).toBe('AI_API_KEY_ACTIVE')
    const reserva = state.doc!.apiKeys!.find((key) => key.name === 'Reserva')!
    expect((await removeAiApiKey('openai', reserva.id, actor)).keys.map((key) => key.name)).toEqual(['Principal'])
    const empty = await removeAiApiKey('openai', keys[0]!.id, actor)
    expect(empty.keys).toEqual([])
    expect(state.doc!.activeApiKeyId).toBeNull()
  })

  it('renomear mantém o id; trocar o segredo da em uso re-testa o provedor', async () => {
    const { keys } = await createAiApiKey('openai', { name: 'Principal', secret: 'sk-1' }, actor)
    mocks.after.mockClear()
    const renamed = await updateAiApiKey('openai', keys[0]!.id, { name: 'Conta Zaturno' }, actor)
    expect(renamed.keys[0]).toMatchObject({ id: keys[0]!.id, name: 'Conta Zaturno' })
    expect(mocks.after).not.toHaveBeenCalled()
    await updateAiApiKey('openai', keys[0]!.id, { secret: 'sk-novo' }, actor)
    expect(mocks.after).toHaveBeenCalledTimes(1)
  })

  it('remover a chave copiada pela migração apaga também o segredo legado; outra chave não mexe nele', async () => {
    const { keys } = await createAiApiKey('openai', { name: 'Principal', secret: 'sk-1' }, actor)
    const migrated = state.doc!.apiKeys![0]!
    state.doc!.secretValues = { apiKey: structuredClone(migrated.secret) }
    await createAiApiKey('openai', { name: 'Reserva', secret: 'sk-2' }, actor)
    const reserva = state.doc!.apiKeys!.find((key) => key.name === 'Reserva')!
    await removeAiApiKey('openai', reserva.id, actor)
    expect(state.doc!.secretValues!.apiKey).toBeDefined()
    await removeAiApiKey('openai', keys[0]!.id, actor)
    expect(state.doc!.secretValues!.apiKey).toBeUndefined()
  })

  it('substituir o segredo da chave copiada pela migração apaga o segredo legado; renomear não', async () => {
    const { keys } = await createAiApiKey('openai', { name: 'Principal', secret: 'sk-1' }, actor)
    state.doc!.secretValues = { apiKey: structuredClone(state.doc!.apiKeys![0]!.secret) }
    await updateAiApiKey('openai', keys[0]!.id, { name: 'Conta Zaturno' }, actor)
    expect(state.doc!.secretValues!.apiKey).toBeDefined()
    await updateAiApiKey('openai', keys[0]!.id, { secret: 'sk-vazada-trocada' }, actor)
    expect(state.doc!.secretValues!.apiKey).toBeUndefined()
  })

  it('chave inexistente responde 404 sem gravar', async () => {
    await createAiApiKey('openai', { name: 'Principal', secret: 'sk-1' }, actor)
    vi.mocked(Integration.updateOne).mockClear()
    const error = await activateAiApiKey('openai', 'key_cccccccccccccccccc', actor).catch((caught: unknown) => caught)
    expect((error as DomainError).status).toBe(404)
    expect(Integration.updateOne).not.toHaveBeenCalled()
  })

  it('provedor desconhecido (ex.: o antigo OpenCode servidor) responde 404', () => {
    expect(() => keyRingProvider('opencode')).toThrow(DomainError)
    expect(keyRingProvider('opencode-go')).toBe('opencode-go')
    expect(keyRingProvider('command-code')).toBe('command-code')
    expect(keyRingProvider('vercel-gateway')).toBe('vercel-gateway')
  })

  it('chaveiro vazio informa quando o provedor usa a chave do .env', async () => {
    state.envKey = true
    expect(await listAiApiKeys('gemini')).toEqual({ keys: [], usingEnvKey: true })
  })
})
