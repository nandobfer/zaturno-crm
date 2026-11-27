import { randomBytes } from 'crypto'
import { beforeEach, describe, expect, it, vi } from 'vitest'

/** Chaveiro do JEV: `keys` = chaves em uso (segredo em claro; cifradas no mock); vazio + `apiKey` = `.env`. */
const config = vi.hoisted(() => ({ apiKey: undefined as string | undefined, keys: [] as Array<{ id: string; name: string; secret: string }> }))
const recordAiUsage = vi.hoisted(() => vi.fn(async () => undefined))
const fetchMock = vi.hoisted(() => vi.fn())

vi.mock('@/lib/integrations/config', async () => ({
  getIntegrationConfig: vi.fn(async () => ({ apiKey: config.apiKey })),
  getIntegration: vi.fn(async () => ({ values: { apiKey: config.apiKey }, secretSources: { apiKey: config.apiKey ? 'env' : 'none' } })),
  selectedApiKeysOf: ((await vi.importActual('@/lib/integrations/config')) as typeof import('@/lib/integrations/config')).selectedApiKeysOf,
}))
vi.mock('@/lib/integrations/store', async () => {
  const { encryptSecret } = await import('@/lib/crypto/secretBox')
  return {
    invalidateStoredIntegrations: vi.fn(),
    loadStoredIntegration: vi.fn(async () =>
      config.keys.length
        ? { integrationId: 'ai_jev', apiKeys: config.keys.map((key, index) => ({ id: key.id, name: key.name, secret: encryptSecret(key.secret), createdAt: new Date(2026, 0, index + 1), updatedAt: new Date(2026, 0, index + 1) })), selectedApiKeyIds: config.keys.map((key) => key.id) }
        : null,
    ),
  }
})
vi.mock('@/lib/integrations/debug', () => ({
  integrationDebug: () => ({}),
  debugFetch: (_dbg: unknown, _label: string, url: string, init: RequestInit) => fetchMock(url, init),
}))
vi.mock('@/lib/ai/usage', () => ({ recordAiUsage }))

import { askJevSystemOne, JEV_DEFAULT_TIMEOUT_MS, listJevModels, retryAfterMs, setJevWait } from '@/lib/ai/jev'
import { resetAiKeyRotation } from '@/lib/ai/api-keys'
import { AiProviderError } from '@/lib/ai/errors'
import { runJevDecision } from '@/lib/ai/jev-tool'
import { classifyNoul, describeJevAnswer, jevToolResult, toJevQuestion } from '@/lib/ai/jev-decisions'

const json = (status: number, body: unknown, headers: Record<string, string> = {}) => ({ status, ok: status >= 200 && status < 300, headers: new Headers(headers), json: async () => body }) as Response
const question = { decisao: { type: 'noul' as const, instructions: 'O cliente quer comprar?' } }
const usage = { feature: 'sales-agent', companyId: 'c1' }
const waits: number[] = []

const KEY_A = 'key_aaaaaaaaaaaaaaaaaa'
const KEY_B = 'key_bbbbbbbbbbbbbbbbbb'
const bearer = (call: unknown[]) => ((call[1] as RequestInit).headers as Record<string, string>).Authorization

beforeEach(() => {
  process.env.INTEGRATIONS_ENCRYPTION_KEY = randomBytes(32).toString('base64')
  resetAiKeyRotation()
  config.apiKey = undefined
  config.keys = [{ id: KEY_A, name: 'Principal', secret: 'tsk-123' }]
  recordAiUsage.mockClear()
  fetchMock.mockReset()
  waits.length = 0
  setJevWait(async (ms) => { waits.push(ms) })
})

describe('cliente JEV', () => {
  it('lista os modelos com a API key', async () => {
    fetchMock.mockResolvedValue(json(200, { models: [{ name: 'jev-latest' }, { name: 'jev-preview' }] }))
    const models = await listJevModels()
    expect(models.map((model) => model.id)).toEqual(['jev-latest', 'jev-preview'])
    expect(fetchMock.mock.calls[0]![0]).toBe('https://api.typesafe.ai/v1/models')
    expect((fetchMock.mock.calls[0]![1] as RequestInit).headers).toMatchObject({ Authorization: 'Bearer tsk-123' })
  })

  it('sem API key falha com mensagem acionável', async () => {
    config.keys = []
    await expect(listJevModels()).rejects.toThrow('JEV sem chave de API em uso')
  })

  it('chaveiro vazio usa a chave do .env e o consumo fica sem chave identificada', async () => {
    config.keys = []
    config.apiKey = 'tsk-env'
    fetchMock.mockResolvedValue(json(200, { answers: { decisao: { type: 'noul', noul: 0.8 } } }))
    await askJevSystemOne({ model: 'jev-latest', state: 's', questions: question, usage })
    expect(bearer(fetchMock.mock.calls[0]!)).toBe('Bearer tsk-env')
    expect(recordAiUsage).toHaveBeenCalledWith(expect.objectContaining({ apiKeyId: null, ok: true }))
  })

  it('duas chaves em uso: chamadas seguidas alternam a chave e cada consumo vai para a que respondeu', async () => {
    config.keys = [
      { id: KEY_A, name: 'Principal', secret: 'tsk-a' },
      { id: KEY_B, name: 'Reserva', secret: 'tsk-b' },
    ]
    fetchMock.mockResolvedValue(json(200, { answers: { decisao: { type: 'noul', noul: 0.8 } } }))
    await askJevSystemOne({ model: 'jev-latest', state: 's', questions: question, usage })
    await askJevSystemOne({ model: 'jev-latest', state: 's', questions: question, usage })
    expect(fetchMock.mock.calls.map(bearer)).toEqual(['Bearer tsk-a', 'Bearer tsk-b'])
    expect(recordAiUsage.mock.calls.map((call) => (call as unknown as [{ apiKeyId: string }])[0].apiKeyId)).toEqual([KEY_A, KEY_B])
  })

  it('429 numa chave passa para a outra sem esperar: a chamada conclui e o consumo vai para a que respondeu', async () => {
    config.keys = [
      { id: KEY_A, name: 'Principal', secret: 'tsk-a' },
      { id: KEY_B, name: 'Reserva', secret: 'tsk-b' },
    ]
    fetchMock.mockImplementation(async (_url: string, init: RequestInit) => ((init.headers as Record<string, string>).Authorization === 'Bearer tsk-a' ? json(429, {}) : json(200, { answers: { decisao: { type: 'noul', noul: 0.8 } } })))
    const response = await askJevSystemOne({ model: 'jev-latest', state: 's', questions: question, usage })
    expect(response.answers.decisao).toEqual({ type: 'noul', noul: 0.8 })
    expect(waits).toEqual([])
    expect(recordAiUsage).toHaveBeenCalledTimes(1)
    expect(recordAiUsage).toHaveBeenCalledWith(expect.objectContaining({ apiKeyId: KEY_B, ok: true }))
  })

  it('todas as chaves recusadas: erro em pt-BR citando cada uma, consumo na última tentada', async () => {
    config.keys = [
      { id: KEY_A, name: 'Principal', secret: 'tsk-a' },
      { id: KEY_B, name: 'Reserva', secret: 'tsk-b' },
    ]
    fetchMock.mockResolvedValue(json(401, {}))
    await expect(askJevSystemOne({ model: 'jev-latest', state: 's', questions: question, usage })).rejects.toThrow('Todas as chaves em uso do JEV falharam: “Principal” (HTTP 401, chave recusada), “Reserva” (HTTP 401, chave recusada).')
    expect(recordAiUsage).toHaveBeenCalledWith(expect.objectContaining({ apiKeyId: KEY_B, ok: false }))
  })

  it('systemone devolve as respostas e registra o consumo sem conteúdo', async () => {
    fetchMock.mockResolvedValue(json(200, { model: 'jev-1', answers: { decisao: { type: 'noul', noul: 0.8 } }, usage: { input_tokens: 120, output_tokens: 3 } }))
    const response = await askJevSystemOne({ model: 'jev-latest', state: 'conversa', questions: question, usage })
    expect(response.answers.decisao).toEqual({ type: 'noul', noul: 0.8 })
    expect(recordAiUsage).toHaveBeenCalledWith(expect.objectContaining({ feature: 'sales-agent', companyId: 'c1', provider: 'jev', model: 'jev-1', apiKeyId: 'key_aaaaaaaaaaaaaaaaaa', fallback: false, ok: true, error: null, usage: { inputTokens: 120, outputTokens: 3 } }))
    const record = JSON.stringify(recordAiUsage.mock.calls[0])
    expect(record).not.toContain('conversa')
  })

  it('ZC-63: custo de tabela pela tarifa do JEV (entrada US$ 0,042/1M; saída gratuita); sem tokens, sem custo', async () => {
    fetchMock.mockResolvedValue(json(200, { model: 'jev-1', answers: { decisao: { type: 'noul', noul: 0.8 } }, usage: { input_tokens: 1_000_000, output_tokens: 500_000 } }))
    await askJevSystemOne({ model: 'jev-latest', state: 'conversa', questions: question, usage })
    expect(recordAiUsage).toHaveBeenLastCalledWith(expect.objectContaining({ listCost: expect.objectContaining({ usd: 0.042, source: 'jev-tariff' }), startedAt: expect.any(Date) }))
    fetchMock.mockResolvedValue(json(200, { answers: { decisao: { type: 'noul', noul: 0.1 } } }))
    await askJevSystemOne({ model: 'jev-latest', state: 'conversa', questions: question, usage })
    expect(recordAiUsage.mock.calls.at(-1)![0]).not.toHaveProperty('listCost')
  })

  it('o corpo vai em bytes (o debug da integração não registra o estado da conversa)', async () => {
    fetchMock.mockResolvedValue(json(200, { answers: { decisao: { type: 'noul', noul: 0.1 } } }))
    await askJevSystemOne({ model: 'jev-latest', state: 'segredo do cliente', questions: question, usage })
    const init = fetchMock.mock.calls[0]![1] as RequestInit
    expect(typeof init.body).not.toBe('string')
    expect(JSON.parse(new TextDecoder().decode(init.body as Uint8Array))).toMatchObject({ model: 'jev-latest', state: 'segredo do cliente' })
  })

  it.each([
    [401, 'O JEV recusou a API key (HTTP 401)'],
    [422, 'O JEV recusou a requisição (HTTP 422): confira o modelo e as perguntas'],
    [500, 'O JEV respondeu HTTP 500'],
  ])('HTTP %i vira erro em pt-BR e o consumo registra a falha', async (status, message) => {
    fetchMock.mockResolvedValue(json(status, {}))
    await expect(askJevSystemOne({ model: 'jev-latest', state: 's', questions: question, usage })).rejects.toThrow(message)
    expect(recordAiUsage).toHaveBeenCalledWith(expect.objectContaining({ ok: false, error: message }))
  })

  it('resposta sem answers é falha', async () => {
    fetchMock.mockResolvedValue(json(200, {}))
    await expect(askJevSystemOne({ model: 'jev-latest', state: 's', questions: question, usage })).rejects.toBeInstanceOf(AiProviderError)
  })

  it('falha do provedor com modelo de reserva: tenta o fallback e marca o consumo', async () => {
    fetchMock.mockResolvedValueOnce(json(500, {})).mockResolvedValueOnce(json(200, { model: 'jev-preview', answers: { decisao: { type: 'noul', noul: 0.9 } } }))
    const response = await askJevSystemOne({ model: 'jev-latest', fallbackModels: ['jev-preview'], state: 's', questions: question, usage })
    expect(response.answers.decisao).toEqual({ type: 'noul', noul: 0.9 })
    expect(JSON.parse(new TextDecoder().decode((fetchMock.mock.calls[1]![1] as RequestInit).body as Uint8Array)).model).toBe('jev-preview')
    expect(recordAiUsage.mock.calls.map((call) => (call as unknown as [{ fallback: boolean; ok: boolean }])[0])).toEqual([expect.objectContaining({ fallback: false, ok: false }), expect.objectContaining({ fallback: true, ok: true })])
  })

  it('principal e 1º modelo de reserva falham: o 2º responde; todos falhando, a mensagem cita cada um', async () => {
    fetchMock.mockResolvedValueOnce(json(500, {})).mockResolvedValueOnce(json(503, {})).mockResolvedValueOnce(json(200, { model: 'jev-old', answers: { decisao: { type: 'noul', noul: 0.2 } } }))
    const response = await askJevSystemOne({ model: 'jev-latest', fallbackModels: ['jev-preview', 'jev-old'], state: 's', questions: question, usage })
    expect(response.model).toBe('jev-old')
    expect(fetchMock).toHaveBeenCalledTimes(3)
    fetchMock.mockReset()
    fetchMock.mockResolvedValue(json(500, {}))
    await expect(askJevSystemOne({ model: 'jev-latest', fallbackModels: ['jev-preview'], state: 's', questions: question, usage })).rejects.toThrow(
      'Todos os provedores falharam. JEV (principal): O JEV respondeu HTTP 500; JEV (1º fallback): O JEV respondeu HTTP 500',
    )
  })

  it('resposta inválida não aciona o modelo de reserva', async () => {
    fetchMock.mockResolvedValue(json(200, {}))
    await expect(askJevSystemOne({ model: 'jev-latest', fallbackModels: ['jev-preview'], state: 's', questions: question, usage })).rejects.toThrow('O JEV não devolveu respostas')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('sem modelo de reserva, a falha original sobe sem alteração', async () => {
    fetchMock.mockResolvedValue(json(500, {}))
    await expect(askJevSystemOne({ model: 'jev-latest', state: 's', questions: question, usage })).rejects.toThrow(/^O JEV respondeu HTTP 500$/)
  })

  it('prazo padrão de 3 s para a chamada inteira', async () => {
    expect(JEV_DEFAULT_TIMEOUT_MS).toBe(3000)
    const spy = vi.spyOn(AbortSignal, 'timeout')
    fetchMock.mockResolvedValue(json(200, { answers: { decisao: { type: 'noul', noul: 0.9 } } }))
    await askJevSystemOne({ model: 'jev-latest', state: 's', questions: question, usage })
    expect(spy).toHaveBeenCalledWith(3000)
    spy.mockRestore()
  })

  it('429 com retry-after dentro do prazo: uma nova tentativa e um único registro de consumo', async () => {
    fetchMock.mockResolvedValueOnce(json(429, {}, { 'retry-after': '1' })).mockResolvedValueOnce(json(200, { model: 'jev-1.13.0', answers: { decisao: { type: 'noul', noul: 0.9 } } }))
    const response = await askJevSystemOne({ model: 'jev-latest', state: 's', questions: question, usage })
    expect(response.model).toBe('jev-1.13.0')
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(waits).toEqual([1000])
    expect(recordAiUsage).toHaveBeenCalledTimes(1)
    expect(recordAiUsage).toHaveBeenCalledWith(expect.objectContaining({ ok: true }))
  })

  it('429 cuja espera excede o prazo: erro de limite sem nova tentativa', async () => {
    fetchMock.mockResolvedValue(json(429, {}, { 'retry-after': '5' }))
    await expect(askJevSystemOne({ model: 'jev-latest', state: 's', questions: question, usage })).rejects.toThrow('O JEV está no limite de requisições')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(recordAiUsage).toHaveBeenCalledWith(expect.objectContaining({ ok: false, error: 'O JEV está no limite de requisições' }))
  })

  it('529 duas vezes: só uma nova tentativa (espera padrão) e erro de sobrecarga', async () => {
    fetchMock.mockResolvedValue(json(529, {}))
    await expect(askJevSystemOne({ model: 'jev-latest', state: 's', questions: question, usage })).rejects.toThrow('O JEV está sobrecarregado')
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(waits).toEqual([250])
  })

  it('retry-after em segundos, em data HTTP ou ausente', () => {
    expect(retryAfterMs('2')).toBe(2000)
    expect(retryAfterMs(new Date(10_000).toUTCString(), 9_000)).toBe(1000)
    expect(retryAfterMs(null)).toBe(250)
    expect(retryAfterMs('amanhã')).toBe(250)
  })
})

describe('ferramenta consultar_jev', () => {
  it('envia o estado do CRM, devolve a decisão vinculante e informa o rastro', async () => {
    fetchMock.mockResolvedValue(json(200, { answers: { decisao: { type: 'choice', choice: 'pneu_a', confidence: 0.82, probabilities: {} } } }))
    const onDecision = vi.fn()
    const result = await runJevDecision({ model: 'jev-latest', state: 'ESTADO DO CRM', usage, onDecision }, { pergunta: 'Qual indicar?', tipo: 'escolha', opcoes: [{ id: 'pneu_a', descricao: 'Pneu A' }, { id: 'pneu_b', descricao: 'Pneu B' }], criterios: null })
    expect(result).toMatchObject({ decisao: 'pneu_a', vinculante: true })
    const body = JSON.parse(new TextDecoder().decode((fetchMock.mock.calls[0]![1] as RequestInit).body as Uint8Array))
    expect(body.state).toBe('ESTADO DO CRM')
    expect(body.questions.decisao).toEqual({ type: 'choice', instructions: 'Qual indicar?', criteria: { pneu_a: 'Pneu A', pneu_b: 'Pneu B' } })
    expect(onDecision).toHaveBeenCalledWith({ pergunta: 'Qual indicar?', resultado: 'pneu_a (confiança 82%)', ok: true })
  })

  it('resposta incerta não é vinculante: o agente decide sozinho', async () => {
    fetchMock.mockResolvedValue(json(200, { answers: { decisao: { type: 'noul', noul: 0.5 } } }))
    const result = await runJevDecision({ model: 'jev-latest', state: 's', usage }, { pergunta: 'Quer comprar?', tipo: 'sim_nao', opcoes: null, criterios: null })
    expect(result).toMatchObject({ incerto: true, orientacao: 'O JEV não tem certeza: decida você mesmo.' })
    expect(result).not.toHaveProperty('vinculante')
  })

  it('falha do JEV não lança: devolve erro e o agente decide sozinho', async () => {
    fetchMock.mockRejectedValue(new Error('ECONNREFUSED'))
    const onDecision = vi.fn()
    const result = await runJevDecision({ model: 'jev-latest', state: 's', usage, onDecision }, { pergunta: 'Está irritado?', tipo: 'sim_nao', opcoes: null, criterios: null })
    expect(result).toEqual({ erro: 'JEV indisponível: decida você mesmo' })
    expect(onDecision.mock.calls[0]![0].ok).toBe(false)
  })

  it('escolha sem opções suficientes não chama o JEV', async () => {
    const result = await runJevDecision({ model: 'jev-latest', state: 's', usage }, { pergunta: 'Qual?', tipo: 'escolha', opcoes: [{ id: 'a', descricao: 'A' }], criterios: null })
    expect(result).toHaveProperty('erro')
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('jev-decisions (puro)', () => {
  it('mapeia sim/não, escolha e nota para noul, choice e score', () => {
    expect(toJevQuestion({ pergunta: 'Quer?', tipo: 'sim_nao', opcoes: null, criterios: { sim: 'aceitou', nao: 'recusou' } })).toEqual({ type: 'noul', instructions: 'Quer?', criteria: { true: 'aceitou', false: 'recusou' } })
    expect(toJevQuestion({ pergunta: 'Urgência?', tipo: 'nota', opcoes: [{ id: '1', descricao: 'baixa' }, { id: '2', descricao: 'alta' }], criterios: null })).toEqual({ type: 'score', instructions: 'Urgência?', criteria: ['baixa', 'alta'] })
  })

  it('três faixas: só respostas seguras decidem', () => {
    const t = { sim: 0.7, nao: 0.3 }
    expect([0.7, 0.69, 0.31, 0.3].map((value) => classifyNoul(value, t))).toEqual(['sim', 'incerto', 'incerto', 'nao'])
    expect(describeJevAnswer({ type: 'noul', noul: 0.5 })).toMatch(/^incerto/)
    expect(jevToolResult({ type: 'noul', noul: 0.2 })).toMatchObject({ decisao: false, vinculante: true })
    expect(jevToolResult({ type: 'choice', choice: 'a', confidence: 0.6, probabilities: {} })).toHaveProperty('incerto', true)
  })
})
