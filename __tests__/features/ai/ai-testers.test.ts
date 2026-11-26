import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  listAiModels: vi.fn(),
  clearAiCatalogCache: vi.fn(),
  verifyCommandCodeKey: vi.fn(),
  verifyVercelGatewayKey: vi.fn(),
  listProviderModels: vi.fn(),
}))

vi.mock('@/lib/ai/catalog', () => ({ listAiModels: mocks.listAiModels, clearAiCatalogCache: mocks.clearAiCatalogCache }))
vi.mock('@/lib/ai/command-code', () => ({ verifyCommandCodeKey: mocks.verifyCommandCodeKey }))
vi.mock('@/lib/ai/vercel-gateway', () => ({ verifyVercelGatewayKey: mocks.verifyVercelGatewayKey }))
vi.mock('@/features/ai/server/settings', () => ({ getAiFeature: vi.fn() }))
vi.mock('@/lib/ai/provider-clients', () => ({ listProviderModels: mocks.listProviderModels }))

import { AI_TESTERS } from '@/features/ai/server/testers'
import { AiProviderError } from '@/lib/ai/errors'
import { IntegrationTestError } from '@/features/integrations/testers/types'
import { mockAiKeyRing } from '../../helpers/ai-key-ring'

function run(tester: (typeof AI_TESTERS)['ai_command_code']) {
  const events: Array<[string, string]> = []
  const result = tester({ emit: (level, message) => events.push([level, message]), signal: new AbortController().signal })
  return { events, result }
}

beforeEach(() => {
  vi.clearAllMocks()
  mockAiKeyRing('ai_deepseek', [])
  mocks.listAiModels.mockResolvedValue([{ id: 'claude-sonnet-4-6' }, { id: 'gpt-5.5' }])
})

describe('conferência por chave (várias em uso)', () => {
  const two = [
    { id: 'key_aaaaaaaaaaaaaaaaaa', name: 'Pessoal', secret: 'sk-a' },
    { id: 'key_bbbbbbbbbbbbbbbbbb', name: 'Trabalho', secret: 'sk-b' },
  ]

  it('com duas em uso, confere cada uma; uma recusada vira aviso no status mesmo com o rodízio cobrindo', async () => {
    mockAiKeyRing('ai_deepseek', two)
    mocks.listProviderModels.mockImplementation(async (_provider: string, _signal: unknown, key: { name: string }) => {
      if (key.name === 'Trabalho') throw new AiProviderError('O DeepSeek recusou a credencial (HTTP 401)')
      return []
    })
    const { events, result } = run(AI_TESTERS.ai_deepseek)
    expect(await result).toEqual({ status: 'warn', message: '1 de 2 chaves aceitas; falhou: “Trabalho” (O DeepSeek recusou a credencial (HTTP 401))' })
    expect(events).toContainEqual(['success', 'Chave “Pessoal” aceita'])
    expect(events).toContainEqual(['error', 'Chave “Trabalho”: O DeepSeek recusou a credencial (HTTP 401)'])
  })

  it('todas aceitas: resultado normal; com uma chave só, não confere de novo', async () => {
    mockAiKeyRing('ai_deepseek', two)
    mocks.listProviderModels.mockResolvedValue([])
    await expect(run(AI_TESTERS.ai_deepseek).result).resolves.toBe('DeepSeek respondendo (2 modelos)')
    expect(mocks.listProviderModels).toHaveBeenCalledTimes(2)
    mocks.listProviderModels.mockClear()
    mockAiKeyRing('ai_deepseek', [two[0]!])
    await run(AI_TESTERS.ai_deepseek).result
    expect(mocks.listProviderModels).not.toHaveBeenCalled()
  })

  it('Gateway: a conferência por chave é pelos créditos de cada chave', async () => {
    mockAiKeyRing('ai_vercel_gateway', two)
    mocks.verifyVercelGatewayKey.mockResolvedValue(undefined)
    await run(AI_TESTERS.ai_vercel_gateway).result
    expect(mocks.verifyVercelGatewayKey.mock.calls.map((call) => (call[1] as { name: string } | undefined)?.name)).toEqual([undefined, 'Pessoal', 'Trabalho'])
  })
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
    expect(mocks.verifyVercelGatewayKey).not.toHaveBeenCalled()
  })
})

describe('testador do Vercel AI Gateway (ai_vercel_gateway)', () => {
  it('confere a chave pelos créditos da conta antes de listar os modelos', async () => {
    mocks.verifyVercelGatewayKey.mockResolvedValue(undefined)
    const { events, result } = run(AI_TESTERS.ai_vercel_gateway)
    await expect(result).resolves.toBe('Vercel AI Gateway respondendo (2 modelos)')
    expect(mocks.verifyVercelGatewayKey.mock.invocationCallOrder[0]!).toBeLessThan(mocks.listAiModels.mock.invocationCallOrder[0]!)
    expect(mocks.listAiModels).toHaveBeenCalledWith('vercel-gateway', expect.objectContaining({ fresh: true }))
    expect(events.map(([, message]) => message)).toContain('Chave aceita pelo Vercel AI Gateway')
    expect(mocks.verifyCommandCodeKey).not.toHaveBeenCalled()
  })

  it('sem créditos (402): o teste falha com a mensagem do provedor e não lista os modelos', async () => {
    mocks.verifyVercelGatewayKey.mockRejectedValue(new AiProviderError('Sem créditos no Vercel AI Gateway (HTTP 402): recarregue a conta'))
    const error = await run(AI_TESTERS.ai_vercel_gateway).result.catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(IntegrationTestError)
    expect(mocks.listAiModels).not.toHaveBeenCalled()
  })
})
