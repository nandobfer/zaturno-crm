import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  listAiModels: vi.fn(),
  clearAiCatalogCache: vi.fn(),
  verifyCommandCodeKey: vi.fn(),
}))

vi.mock('@/lib/ai/catalog', () => ({ listAiModels: mocks.listAiModels, clearAiCatalogCache: mocks.clearAiCatalogCache }))
vi.mock('@/lib/ai/command-code', () => ({ verifyCommandCodeKey: mocks.verifyCommandCodeKey }))
vi.mock('@/features/ai/server/settings', () => ({ getAiFeature: vi.fn() }))

import { AI_TESTERS } from '@/features/ai/server/testers'
import { AiProviderError } from '@/lib/ai/errors'
import { IntegrationTestError } from '@/features/integrations/testers/types'

function run(tester: (typeof AI_TESTERS)['ai_command_code']) {
  const events: Array<[string, string]> = []
  const result = tester({ emit: (level, message) => events.push([level, message]), signal: new AbortController().signal })
  return { events, result }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.listAiModels.mockResolvedValue([{ id: 'claude-sonnet-4-6' }, { id: 'gpt-5.5' }])
})

describe('testador do Command Code (ai_command_code)', () => {
  it('confere a chave antes de listar os modelos (a lista é pública) e só então lista', async () => {
    mocks.verifyCommandCodeKey.mockResolvedValue(undefined)
    const { events, result } = run(AI_TESTERS.ai_command_code)
    await expect(result).resolves.toBe('Command Code respondendo (2 modelos)')
    expect(mocks.verifyCommandCodeKey).toHaveBeenCalledTimes(1)
    expect(mocks.verifyCommandCodeKey.mock.invocationCallOrder[0]!).toBeLessThan(mocks.listAiModels.mock.invocationCallOrder[0]!)
    expect(mocks.listAiModels).toHaveBeenCalledWith('command-code', expect.objectContaining({ fresh: true }))
    expect(events.map(([, message]) => message)).toEqual(['Listando os modelos do Command Code', 'Chave aceita pelo Command Code', '2 modelo(s) disponíveis'])
  })

  it.each([
    ['401', 'O Command Code recusou a chave (HTTP 401): confira a chave em Integrações › Inteligência artificial › Command Code'],
    ['403', 'O plano Go do Command Code não dá acesso à API (HTTP 403): use GOAT, Pro, Max, Team ou Provider'],
    ['429', 'Limite de requisições do Command Code atingido (HTTP 429): aguarde e tente novamente'],
  ])('chave recusada (%s): o teste falha com a mensagem do provedor e não lista os modelos', async (_status, message) => {
    mocks.verifyCommandCodeKey.mockRejectedValue(new AiProviderError(message))
    const { events, result } = run(AI_TESTERS.ai_command_code)
    const error = await result.catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(IntegrationTestError)
    expect((error as Error).message).toBe(message)
    expect(mocks.listAiModels).not.toHaveBeenCalled()
    expect(events.map(([, text]) => text)).not.toContain('Chave aceita pelo Command Code')
  })

  it('os demais provedores com lista autenticada não passam pela conferência do Command Code', async () => {
    await run(AI_TESTERS.ai_deepseek).result
    expect(mocks.verifyCommandCodeKey).not.toHaveBeenCalled()
  })
})
