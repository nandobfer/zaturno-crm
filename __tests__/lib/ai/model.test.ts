import { beforeEach, describe, expect, it, vi } from 'vitest'

/** ZC-84: a empresa é o usuário final da IA; `prepareLanguageModel` repassa o id cru à biblioteca (que aplica o SHA-256). */

const mocks = vi.hoisted(() => ({ prepareModel: vi.fn(async () => ({ model: {} })) }))

vi.mock('@/lib/ai/runtime', () => ({ iaReady: async () => undefined }))
vi.mock('@nandobfer/integracoes/ia/server', () => ({ prepareModel: mocks.prepareModel }))

import { aiEndUserOf, prepareLanguageModel } from '@/lib/ai/model'

beforeEach(() => vi.clearAllMocks())

describe('prepareLanguageModel — usuário final', () => {
  it('com empresa, repassa o endUser', async () => {
    await prepareLanguageModel('openai', 'gpt-5', null, undefined, '64b000000000000000000001')
    expect(mocks.prepareModel).toHaveBeenCalledWith({ provider: 'openai', model: 'gpt-5', variant: null, signal: undefined, endUser: '64b000000000000000000001' })
  })

  it('sem empresa, a chave endUser nem vai (a biblioteca usa o id de reserva do provedor)', async () => {
    await prepareLanguageModel('openai', 'gpt-5', null)
    await prepareLanguageModel('openai', 'gpt-5', null, undefined, null)
    for (const [request] of mocks.prepareModel.mock.calls as unknown as Array<[Record<string, unknown>]>) expect('endUser' in request).toBe(false)
  })
})

describe('prepareLanguageModel — sessão da conversa', () => {
  it('repassa o id da conversa à biblioteca (exigido pelo Command Code); sem ele, a chave nem vai', async () => {
    await prepareLanguageModel('command-code', 'deepseek/deepseek-v4.1-flash', null, undefined, null, 'zaturno-assistente-s1')
    await prepareLanguageModel('command-code', 'deepseek/deepseek-v4.1-flash', null)
    const [withSession, without] = (mocks.prepareModel.mock.calls as unknown as Array<[Record<string, unknown>]>).map(([request]) => request)
    expect(withSession!.session).toBe('zaturno-assistente-s1')
    expect('session' in without!).toBe(false)
  })
})

describe('aiEndUserOf', () => {
  it('a mesma empresa dá sempre o mesmo id; empresas diferentes, ids diferentes', () => {
    expect(aiEndUserOf(' 64B000000000000000000001 ')).toBe('64b000000000000000000001')
    expect(aiEndUserOf('64b000000000000000000001')).toBe(aiEndUserOf('64B000000000000000000001'))
    expect(aiEndUserOf('64b000000000000000000001')).not.toBe(aiEndUserOf('64b000000000000000000002'))
  })

  it('sem empresa, não há usuário final', () => {
    expect(aiEndUserOf(null)).toBeUndefined()
    expect(aiEndUserOf(undefined)).toBeUndefined()
    expect(aiEndUserOf('  ')).toBeUndefined()
  })
})
