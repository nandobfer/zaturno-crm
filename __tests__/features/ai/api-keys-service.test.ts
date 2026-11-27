import { randomBytes } from 'crypto'
import { beforeEach, describe, expect, it, vi } from 'vitest'

type Key = { id: string; name: string; secret: unknown; createdAt: Date; updatedAt: Date }
type Doc = { integrationId: string; apiKeys?: Key[]; selectedApiKeyIds?: string[]; secretValues?: Record<string, unknown> } | null
type Filter = { 'apiKeys.id'?: string; apiKeys?: { $size: number }; selectedApiKeyIds?: { $all: string[]; $not: { $size: number } } | { $ne: string } }

/**
 * Documento da integração em memória: aplica o subconjunto de `$push`/`$set`/`$pull`/`$addToSet` usado pelo serviço.
 * `readGate`: quando definido, as leituras esperam por ele (simula duas requisições que leem antes de qualquer gravação).
 */
const state = vi.hoisted(() => ({ doc: null as Doc, envKey: false, readGate: null as Promise<void> | null, reads: 0 }))
const mocks = vi.hoisted(() => ({
  recordAudit: vi.fn(async () => undefined),
  publish: vi.fn(async () => undefined),
  after: vi.fn(),
  clearCatalog: vi.fn(),
  invalidate: vi.fn(),
  notices: vi.fn(async () => new Map<string, string[]>()),
}))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit, AcaoAuditoria: { CRIAR: 'CRIAR', ATUALIZAR: 'ATUALIZAR', EXCLUIR: 'EXCLUIR' } }))
vi.mock('@/lib/pusher/channels', () => ({ integrationChannel: (id: string) => `private-integration-${id}`, publishToChannels: mocks.publish }))
vi.mock('@/lib/after-response', () => ({ runAfterResponse: mocks.after }))
vi.mock('@/lib/ai/catalog', () => ({ clearAiCatalogCache: mocks.clearCatalog }))
vi.mock('@/lib/integrations/store', () => ({ invalidateStoredIntegrations: mocks.invalidate }))
vi.mock('@/features/ai-billing/server/key-notices', () => ({ keyBillingNotices: mocks.notices }))
vi.mock('@/lib/integrations/config', async () => ({
  getIntegration: vi.fn(async () => ({ secretSources: { apiKey: state.envKey ? 'env' : 'none' } })),
  selectedApiKeysOf: ((await vi.importActual('@/lib/integrations/config')) as typeof import('@/lib/integrations/config')).selectedApiKeysOf,
}))
vi.mock('@/lib/db/models/Integration', () => {
  function Integration(this: { set: () => void; save: () => Promise<void> }, init: { integrationId: string }) {
    this.set = () => undefined
    this.save = async () => {
      state.doc = { integrationId: init.integrationId }
    }
  }
  Object.assign(Integration, {
    findOne: () => ({
      select: () => ({
        lean: async () => {
          const snapshot = state.doc ? structuredClone(state.doc) : null
          state.reads += 1
          if (state.readGate) await state.readGate
          return snapshot
        },
      }),
    }),
    exists: async () => state.doc !== null,
    updateOne: vi.fn(async (filter: Filter, update: Record<string, Record<string, unknown>>) => {
      const doc = state.doc!
      if (filter['apiKeys.id'] && !doc.apiKeys?.some((key) => key.id === filter['apiKeys.id'])) return { matchedCount: 0 }
      if (filter.apiKeys && (doc.apiKeys ?? []).length !== filter.apiKeys.$size) return { matchedCount: 0 }
      const ids = doc.selectedApiKeyIds ?? []
      if (filter.selectedApiKeyIds && '$ne' in filter.selectedApiKeyIds && ids.includes(filter.selectedApiKeyIds.$ne)) return { matchedCount: 0 }
      if (filter.selectedApiKeyIds && '$all' in filter.selectedApiKeyIds) {
        if (!filter.selectedApiKeyIds.$all.every((id) => ids.includes(id)) || ids.length === filter.selectedApiKeyIds.$not.$size) return { matchedCount: 0 }
      }
      // Recalcular a lista em memória e sobrescrever perde seleções simultâneas: só a criação (com `$push`) pode usar `$set`.
      if (update.$set && 'selectedApiKeyIds' in update.$set && !update.$push) throw new Error('selectedApiKeyIds só pode ser gravado por $addToSet/$pull fora da criação')
      if (update.$push?.apiKeys) doc.apiKeys = [...(doc.apiKeys ?? []), update.$push.apiKeys as Key]
      if (update.$pull?.apiKeys) doc.apiKeys = (doc.apiKeys ?? []).filter((key) => key.id !== (update.$pull!.apiKeys as { id: string }).id)
      const pulled = update.$pull?.selectedApiKeyIds as string | { $in: string[] } | undefined
      if (pulled !== undefined) doc.selectedApiKeyIds = (doc.selectedApiKeyIds ?? []).filter((id) => (typeof pulled === 'string' ? id !== pulled : !pulled.$in.includes(id)))
      const added = update.$addToSet?.selectedApiKeyIds as string | undefined
      if (added && !(doc.selectedApiKeyIds ?? []).includes(added)) doc.selectedApiKeyIds = [...(doc.selectedApiKeyIds ?? []), added]
      if (update.$unset?.['secretValues.apiKey'] !== undefined && doc.secretValues) delete doc.secretValues.apiKey
      for (const [path, value] of Object.entries(update.$set ?? {})) {
        if (path === 'selectedApiKeyIds') doc.selectedApiKeyIds = value as string[]
        else if (path.startsWith('apiKeys.$.')) {
          const target = doc.apiKeys!.find((key) => key.id === filter['apiKeys.id'])!
          ;(target as Record<string, unknown>)[path.slice('apiKeys.$.'.length)] = value
        }
      }
      return { matchedCount: 1 }
    }),
  })
  return { Integration }
})

import { DomainError } from '@/lib/auth/company-route'
import { createAiApiKey, keyRingProvider, listAiApiKeys, removeAiApiKey, setAiApiKeySelected, updateAiApiKey, updateAiKeyBilling } from '@/features/ai/server/api-keys'
import { Integration } from '@/lib/db/models/Integration'

const actor = { userId: 'u1', authId: 'user_1' }

beforeEach(() => {
  vi.clearAllMocks()
  state.doc = null
  state.envKey = false
  state.readGate = null
  state.reads = 0
  process.env.INTEGRATIONS_ENCRYPTION_KEY = randomBytes(32).toString('base64')
})

/** Roda as operações com as leituras do chaveiro feitas antes de qualquer gravação (requisições simultâneas). */
async function concurrently<T>(...ops: Array<() => Promise<T>>): Promise<PromiseSettledResult<T>[]> {
  let release: () => void = () => undefined
  state.readGate = new Promise<void>((resolve) => (release = resolve))
  const before = state.reads
  const running = Promise.allSettled(ops.map((op) => op()))
  await vi.waitFor(() => expect(state.reads - before).toBe(ops.length))
  state.readGate = null
  release()
  return running
}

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

  it('pôr outra chave em uso deixa as duas em uso, audita, testa o provedor depois da resposta e avisa em tempo real só com o provedor', async () => {
    await createAiApiKey('openai', { name: 'Principal', secret: 'sk-1' }, actor)
    const { keys } = await createAiApiKey('openai', { name: 'Reserva', secret: 'sk-2' }, actor)
    mocks.after.mockClear()
    const ring = await setAiApiKeySelected('openai', keys.find((key) => key.name === 'Reserva')!.id, { selected: true }, actor)
    expect(ring.keys.map((key) => [key.name, key.active]).sort()).toEqual([['Principal', true], ['Reserva', true]])
    expect(mocks.recordAudit).toHaveBeenLastCalledWith(expect.objectContaining({ acao: 'ATUALIZAR', antes: { provider: 'openai', name: 'Reserva', emUso: false }, depois: { provider: 'openai', name: 'Reserva', emUso: true } }))
    expect(mocks.clearCatalog).toHaveBeenCalled()
    expect(mocks.after).toHaveBeenCalledTimes(1)
    expect(mocks.publish).toHaveBeenLastCalledWith(['private-integration-ai_openai'], 'ai-provider-keys-updated', { provider: 'openai' })
  })

  it('tirar de uso uma de duas em uso audita a marcação; a última em uso não sai (409)', async () => {
    const { keys } = await createAiApiKey('openai', { name: 'Principal', secret: 'sk-1' }, actor)
    const second = await createAiApiKey('openai', { name: 'Reserva', secret: 'sk-2' }, actor)
    const reserva = second.keys.find((key) => key.name === 'Reserva')!
    await setAiApiKeySelected('openai', reserva.id, { selected: true }, actor)
    const ring = await setAiApiKeySelected('openai', keys[0]!.id, { selected: false }, actor)
    expect(ring.keys.filter((key) => key.active).map((key) => key.name)).toEqual(['Reserva'])
    expect(mocks.recordAudit).toHaveBeenLastCalledWith(expect.objectContaining({ entidadeId: `openai:${keys[0]!.id}`, antes: expect.objectContaining({ emUso: true }), depois: expect.objectContaining({ emUso: false }) }))
    mocks.recordAudit.mockClear()
    const error = await setAiApiKeySelected('openai', reserva.id, { selected: false }, actor).catch((caught: unknown) => caught)
    expect((error as DomainError).status).toBe(409)
    expect((error as DomainError).code).toBe('AI_API_KEY_LAST_ACTIVE')
    expect(state.doc!.selectedApiKeyIds).toEqual([reserva.id])
    expect(mocks.recordAudit).not.toHaveBeenCalled()
  })

  it('tirar de uso que perde a corrida (o rodízio ficou com uma só no meio) responde 409 de conflito sem auditar', async () => {
    const { keys } = await createAiApiKey('openai', { name: 'Principal', secret: 'sk-1' }, actor)
    const second = await createAiApiKey('openai', { name: 'Reserva', secret: 'sk-2' }, actor)
    const reserva = second.keys.find((key) => key.name === 'Reserva')!
    await setAiApiKeySelected('openai', reserva.id, { selected: true }, actor)
    const original = vi.mocked(Integration.updateOne).getMockImplementation()!
    vi.mocked(Integration.updateOne).mockImplementationOnce(async (filter, update) => {
      state.doc!.selectedApiKeyIds = [keys[0]!.id]
      return original(filter as never, update as never) as never
    })
    mocks.recordAudit.mockClear()
    const error = await setAiApiKeySelected('openai', keys[0]!.id, { selected: false }, actor).catch((caught: unknown) => caught)
    expect((error as DomainError).code).toBe('AI_API_KEY_CONFLICT')
    expect(state.doc!.selectedApiKeyIds).toEqual([keys[0]!.id])
    expect(mocks.recordAudit).not.toHaveBeenCalled()
  })

  /** Três chaves; `inUse` = as em uso. Devolve os ids na ordem de cadastro (A, B, C). */
  async function threeKeys(inUse: Array<0 | 1 | 2>): Promise<string[]> {
    await createAiApiKey('openai', { name: 'A', secret: 'sk-a' }, actor)
    await createAiApiKey('openai', { name: 'B', secret: 'sk-b' }, actor)
    await createAiApiKey('openai', { name: 'C', secret: 'sk-c' }, actor)
    const ids = state.doc!.apiKeys!.map((key) => key.id)
    state.doc!.selectedApiKeyIds = inUse.map((index) => ids[index]!)
    vi.clearAllMocks()
    return ids
  }

  it('pôr duas chaves diferentes em uso ao mesmo tempo: nenhuma seleção se perde', async () => {
    const [a, b, c] = await threeKeys([0])
    const results = await concurrently(
      () => setAiApiKeySelected('openai', b!, { selected: true }, actor),
      () => setAiApiKeySelected('openai', c!, { selected: true }, actor),
    )
    expect(results.map((result) => result.status)).toEqual(['fulfilled', 'fulfilled'])
    expect([...state.doc!.selectedApiKeyIds!].sort()).toEqual([a, b, c].sort())
    expect((await listAiApiKeys('openai')).keys.every((key) => key.active)).toBe(true)
  })

  it('remover ao mesmo tempo as duas chaves em uso: uma sai, a outra responde 409 de conflito sem auditar e o provedor continua com chave em uso', async () => {
    const [a, b] = await threeKeys([0, 1])
    const results = await concurrently(
      () => removeAiApiKey('openai', a!, actor),
      () => removeAiApiKey('openai', b!, actor),
    )
    const rejected = results.filter((result): result is PromiseRejectedResult => result.status === 'rejected')
    expect(rejected).toHaveLength(1)
    expect((rejected[0]!.reason as DomainError).code).toBe('AI_API_KEY_CONFLICT')
    expect(state.doc!.selectedApiKeyIds).toHaveLength(1)
    expect(state.doc!.apiKeys).toHaveLength(2)
    expect(mocks.recordAudit).toHaveBeenCalledTimes(1)
  })

  it('remover uma em uso enquanto outra pessoa tira a outra de uso: só uma das duas grava', async () => {
    const [a, b] = await threeKeys([0, 1])
    const results = await concurrently(
      () => removeAiApiKey('openai', a!, actor),
      () => setAiApiKeySelected('openai', b!, { selected: false }, actor),
    )
    expect(results.filter((result) => result.status === 'rejected')).toHaveLength(1)
    expect(state.doc!.selectedApiKeyIds).toHaveLength(1)
  })

  it('remover uma fora de uso que outra pessoa pôs em uso no meio responde 409 de conflito', async () => {
    const [, , c] = await threeKeys([0])
    const original = vi.mocked(Integration.updateOne).getMockImplementation()!
    vi.mocked(Integration.updateOne).mockImplementationOnce(async (filter, update) => {
      state.doc!.selectedApiKeyIds = [...state.doc!.selectedApiKeyIds!, c!]
      return original(filter as never, update as never) as never
    })
    const error = await removeAiApiKey('openai', c!, actor).catch((caught: unknown) => caught)
    expect((error as DomainError).code).toBe('AI_API_KEY_CONFLICT')
    expect(state.doc!.apiKeys).toHaveLength(3)
  })

  it('remover a única chave enquanto outra pessoa cadastra uma segunda responde 409 de conflito, sem auditar, com as duas intactas', async () => {
    const { keys } = await createAiApiKey('openai', { name: 'A', secret: 'sk-a' }, actor)
    const only = keys[0]!.id
    const original = vi.mocked(Integration.updateOne).getMockImplementation()!
    vi.mocked(Integration.updateOne).mockImplementationOnce(async (filter, update) => {
      // A segunda chave entra fora de uso (já havia uma em uso) entre a leitura e a gravação da remoção.
      state.doc!.apiKeys = [...state.doc!.apiKeys!, { id: 'key_bbbbbbbbbbbbbbbbbb', name: 'B', secret: {}, createdAt: new Date(), updatedAt: new Date() }]
      return original(filter as never, update as never) as never
    })
    mocks.recordAudit.mockClear()
    const error = await removeAiApiKey('openai', only, actor).catch((caught: unknown) => caught)
    expect((error as DomainError).code).toBe('AI_API_KEY_CONFLICT')
    expect(state.doc!.apiKeys!.map((key) => key.id)).toEqual([only, 'key_bbbbbbbbbbbbbbbbbb'])
    expect(state.doc!.selectedApiKeyIds).toEqual([only])
    expect(mocks.recordAudit).not.toHaveBeenCalled()
  })

  it('a última em uso só é removida quando é a única chave (409 com outras cadastradas); outra em uso sai do rodízio', async () => {
    const { keys } = await createAiApiKey('openai', { name: 'Principal', secret: 'sk-1' }, actor)
    await createAiApiKey('openai', { name: 'Reserva', secret: 'sk-2' }, actor)
    const error = await removeAiApiKey('openai', keys[0]!.id, actor).catch((caught: unknown) => caught)
    expect((error as DomainError).code).toBe('AI_API_KEY_LAST_ACTIVE')
    const reserva = state.doc!.apiKeys!.find((key) => key.name === 'Reserva')!
    await setAiApiKeySelected('openai', reserva.id, { selected: true }, actor)
    expect((await removeAiApiKey('openai', reserva.id, actor)).keys.map((key) => key.name)).toEqual(['Principal'])
    expect(state.doc!.selectedApiKeyIds).toEqual([keys[0]!.id])
    const empty = await removeAiApiKey('openai', keys[0]!.id, actor)
    expect(empty.keys).toEqual([])
    expect(state.doc!.selectedApiKeyIds).toEqual([])
  })

  it('sem nenhuma em uso, a nova chave entra em uso', async () => {
    await createAiApiKey('openai', { name: 'Principal', secret: 'sk-1' }, actor)
    state.doc!.selectedApiKeyIds = []
    const ring = await createAiApiKey('openai', { name: 'Reserva', secret: 'sk-2' }, actor)
    expect(ring.keys.find((key) => key.name === 'Reserva')!.active).toBe(true)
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
    const error = await setAiApiKeySelected('openai', 'key_cccccccccccccccccc', { selected: true }, actor).catch((caught: unknown) => caught)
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

describe('plano de cobrança da chave (ZC-63)', () => {
  const credits = { mode: 'credits', faceValueUsd: 300, paidAmount: 0, paidCurrency: 'USD', startsAt: null, expiresAt: '2027-01-31', exhaustedAt: null }

  it('sem plano salvo, a chave é pago por uso', async () => {
    const { keys } = await createAiApiKey('openai', { name: 'Principal', secret: 'sk-1' }, actor)
    expect(keys[0]).toMatchObject({ billing: { mode: 'usage' }, billingNotices: [] })
  })

  it('grava o plano com setAt, audita antes/depois sem segredo, avisa o provedor e o painel e não mexe no rodízio', async () => {
    const { keys } = await createAiApiKey('openai', { name: 'Principal', secret: 'sk-segredo' }, actor)
    vi.clearAllMocks()
    mocks.notices.mockResolvedValue(new Map([[keys[0]!.id, ['O CRM já usou US$ 0,00 de US$ 300,00 (custo de tabela); restam US$ 300,00.']]]))
    const ring = await updateAiKeyBilling('openai', keys[0]!.id, credits, actor)
    expect(ring.keys[0]).toMatchObject({ billing: credits, billingNotices: [expect.stringContaining('restam')] })
    expect((state.doc!.apiKeys![0] as Record<string, unknown>).billing).toMatchObject({ ...credits, setAt: expect.any(String) })
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'ChaveApiIA', acao: 'ATUALIZAR', antes: { provider: 'openai', name: 'Principal', plano: { mode: 'usage' } }, depois: { provider: 'openai', name: 'Principal', plano: credits } }))
    expect(JSON.stringify(mocks.recordAudit.mock.calls)).not.toContain('sk-segredo')
    expect(mocks.publish).toHaveBeenCalledWith(['private-integration-ai_openai'], 'ai-provider-keys-updated', { provider: 'openai' })
    expect(mocks.publish).toHaveBeenCalledWith(['private-integration-ai'], 'ai-provider-keys-updated', { provider: 'openai' })
    expect(mocks.after).not.toHaveBeenCalled()
    expect(mocks.clearCatalog).not.toHaveBeenCalled()
  })

  it('setAt só renova quando a modalidade muda; plano igual não grava nem audita', async () => {
    const { keys } = await createAiApiKey('openai', { name: 'Principal', secret: 'sk-1' }, actor)
    const id = keys[0]!.id
    await updateAiKeyBilling('openai', id, credits, actor)
    const first = ((state.doc!.apiKeys![0] as Record<string, unknown>).billing as { setAt: string }).setAt
    await updateAiKeyBilling('openai', id, { ...credits, expiresAt: '2027-03-31' }, actor)
    expect(((state.doc!.apiKeys![0] as Record<string, unknown>).billing as { setAt: string }).setAt).toBe(first)
    vi.clearAllMocks()
    await updateAiKeyBilling('openai', id, { ...credits, expiresAt: '2027-03-31' }, actor)
    expect(mocks.recordAudit).not.toHaveBeenCalled()
  })

  it('plano inválido é recusado pelo schema sem gravar', async () => {
    const { keys } = await createAiApiKey('openai', { name: 'Principal', secret: 'sk-1' }, actor)
    vi.clearAllMocks()
    await expect(updateAiKeyBilling('openai', keys[0]!.id, { mode: 'subscription', amount: -1, currency: 'USD', renewalDay: 40, iofPercent: null }, actor)).rejects.toThrow()
    expect(mocks.recordAudit).not.toHaveBeenCalled()
  })

  it('chave inexistente e JEV (sem plano) respondem 404', async () => {
    await createAiApiKey('openai', { name: 'Principal', secret: 'sk-1' }, actor)
    const missing = await updateAiKeyBilling('openai', 'key_zzzzzzzzzzzzzzzzzz', credits, actor).catch((caught: unknown) => caught)
    expect((missing as DomainError).status).toBe(404)
    const jev = await updateAiKeyBilling('jev', 'key_zzzzzzzzzzzzzzzzzz', credits, actor).catch((caught: unknown) => caught)
    expect((jev as DomainError).status).toBe(404)
  })
})
