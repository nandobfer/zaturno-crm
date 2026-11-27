import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/** ZC-69 (F3): ligação real do verificador "é robô?" com o JEV e com os modelos de texto. */

const mocks = vi.hoisted(() => ({ askJev: vi.fn(), generate: vi.fn() }))

vi.mock('@/lib/ai/jev', () => ({ askJevSystemOne: mocks.askJev }))
vi.mock('@/lib/ai/generate', () => ({ generateAi: mocks.generate }))

import { createRobotCheckPort } from '@/features/sales-agent/services/robot-check-service'
import { DEFAULT_ROBOT_CHECK, DEFAULT_SALES_AGENT_FEATURE } from '@/features/ai/schemas'
import { AiProviderError } from '@/lib/ai/errors'
import { ROBOT_CHECK_DEADLINE_MS, ROBOT_DEADLINE_ERROR, ROBOT_QUESTION_ID } from '@/features/sales-agent/utils/jev-robot'

const request = { texto: 'Digite 1 para Vendas', historico: [{ autor: 'agente' as const, texto: 'Olá!' }], ultimaMensagemAgente: 'Olá!' }
const jevSettings = { ...DEFAULT_SALES_AGENT_FEATURE, jev: { enabled: true, model: 'jev-latest', fallbacks: [{ provider: 'jev' as const, model: 'jev-preview', variant: null }] }, robo: { ...DEFAULT_ROBOT_CHECK, instructions: 'Is it a bot?' } }
const textSettings = { ...DEFAULT_SALES_AGENT_FEATURE, enabled: true, provider: 'gemini' as const, model: 'g-1', robo: { ...DEFAULT_ROBOT_CHECK, fonte: 'agente' as const } }

beforeEach(() => vi.clearAllMocks())
afterEach(() => vi.useRealTimers())

describe('createRobotCheckPort', () => {
  it('JEV: manda a pergunta remetente_robo com o estado e as reservas; "sim" alto vira robô com a versão que respondeu', async () => {
    mocks.askJev.mockResolvedValue({ answers: { [ROBOT_QUESTION_ID]: { type: 'noul', noul: 0.91 } }, model: 'jev-1.13.0' })
    const result = await createRobotCheckPort(jevSettings, 'c1')!.check(request)
    expect(result).toEqual({ ok: true, resposta: 'sim', valor: 0.91, modelo: 'jev-1.13.0' })
    const call = mocks.askJev.mock.calls[0]![0]
    expect(call).toMatchObject({ model: 'jev-latest', fallbackModels: ['jev-preview'], usage: { feature: 'sales-agent', companyId: 'c1' }, state: { conversa: { nova_mensagem: 'Digite 1 para Vendas', ultima_mensagem_agente: 'Olá!' } } })
    expect(call.questions[ROBOT_QUESTION_ID]).toMatchObject({ type: 'noul', instructions: 'Is it a bot?' })
  })

  it('JEV que lança AiProviderError: { ok: false } com a mensagem do provedor', async () => {
    mocks.askJev.mockRejectedValue(new AiProviderError('Limite de requisições do JEV'))
    expect(await createRobotCheckPort(jevSettings, 'c1')!.check(request)).toEqual({ ok: false, error: 'Limite de requisições do JEV' })
  })

  it('modelo de texto: instrução com a regra de saída e JSON válido', async () => {
    mocks.generate.mockResolvedValue({ ok: true, text: '{"robo":"nao"}' })
    expect(await createRobotCheckPort(textSettings, 'c1')!.check(request)).toEqual({ ok: true, resposta: 'nao', valor: null, modelo: 'g-1' })
    const call = mocks.generate.mock.calls[0]![0]
    expect(call).toMatchObject({ provider: 'gemini', model: 'g-1', timeoutMs: ROBOT_CHECK_DEADLINE_MS, usage: { feature: 'sales-agent', companyId: 'c1' } })
    expect(call.instructions).toContain('{"robo":"sim"}')
    expect(JSON.parse(call.prompt)).toMatchObject({ conversa: { nova_mensagem: 'Digite 1 para Vendas' } })
  })

  it('modelo de texto com falha (resultado ou exceção): { ok: false }', async () => {
    mocks.generate.mockResolvedValueOnce({ ok: false, error: 'Provedor fora do ar' })
    expect(await createRobotCheckPort(textSettings, 'c1')!.check(request)).toEqual({ ok: false, error: 'Provedor fora do ar' })
    mocks.generate.mockRejectedValueOnce(new Error('rede'))
    expect(await createRobotCheckPort(textSettings, 'c1')!.check(request)).toEqual({ ok: false, error: 'rede' })
  })

  it('F1: prazo total esgotado cancela a chamada e vale "indisponível" (o agente atende)', async () => {
    vi.useFakeTimers()
    let signal: AbortSignal | undefined
    mocks.generate.mockImplementation((input: { signal: AbortSignal }) => {
      signal = input.signal
      return new Promise(() => undefined)
    })
    const pending = createRobotCheckPort(textSettings, 'c1')!.check(request)
    await vi.advanceTimersByTimeAsync(ROBOT_CHECK_DEADLINE_MS)
    expect(await pending).toEqual({ ok: false, error: ROBOT_DEADLINE_ERROR })
    expect(signal?.aborted).toBe(true)
  })
})
