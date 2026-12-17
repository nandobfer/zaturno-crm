import { describe, expect, it } from 'vitest'
import { dynamicTool, isStepCount, jsonSchema, streamText, type ModelMessage } from 'ai'
import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import { buildHistory, withReasoningPolicy, type StoredTurnMessages } from '@/features/assistant/history'

/**
 * Política de raciocínio dos turnos passados (ZC-91, cache de prompt), conferida nas requisições REALMENTE serializadas
 * pelo adaptador OpenAI compatível (o mesmo do Command Code/OpenCode Go/Kado): a 1ª requisição do turno N+1, sem corte,
 * precisa começar exatamente com a última requisição do turno N — que leva o raciocínio (`reasoning_content`) e o
 * resultado grande da ferramenta.
 */

type Body = { messages: Array<Record<string, unknown>> }

const chunk = (delta: Record<string, unknown>, finish: string | null = null) => `data: ${JSON.stringify({ id: 'c1', object: 'chat.completion.chunk', created: 0, model: 'm', choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`
const sse = (...parts: string[]) => new Response([...parts, 'data: [DONE]\n\n'].join(''), { headers: { 'content-type': 'text/event-stream' } })

function provider(responses: Response[]) {
  const bodies: Body[] = []
  const fetch = async (_url: RequestInfo | URL, init?: RequestInit) => {
    bodies.push(JSON.parse(String(init?.body)) as Body)
    return responses.shift()!
  }
  return { model: createOpenAICompatible({ name: 'cc', baseURL: 'https://provedor.test/v1', apiKey: 'k', fetch: fetch as typeof globalThis.fetch }).chatModel('m'), bodies }
}

const BIG = 'cliente '.repeat(4_000)
const tools = { clientes_listar: dynamicTool({ description: 'Lista clientes', inputSchema: jsonSchema({ type: 'object', properties: {} }), execute: async () => BIG }) }

async function run(model: ReturnType<typeof provider>['model'], messages: ModelMessage[]) {
  const result = streamText({ model, instructions: 'sys', messages, tools, stopWhen: isStepCount(5), maxRetries: 0 })
  for await (const part of result.fullStream) if (part.type === 'error') throw part.error
  return (await result.responseMessages) as unknown[]
}

async function turnN() {
  const api = provider([
    sse(chunk({ reasoning_content: 'Preciso listar os clientes.' }), chunk({ tool_calls: [{ index: 0, id: 'call_1', type: 'function', function: { name: 'clientes_listar', arguments: '{}' } }] }), chunk({}, 'tool_calls')),
    sse(chunk({ reasoning_content: 'Agora resumo.' }), chunk({ content: 'Encontrei os clientes.' }), chunk({}, 'stop')),
  ])
  const user1 = { role: 'user', content: 'Liste os clientes' }
  const response = await run(api.model, [user1 as ModelMessage])
  return { lastRequest: api.bodies.at(-1)!, stored: [{ seq: 0, role: 'user', modelMessages: [user1] }, { seq: 1, role: 'assistant', modelMessages: response, provider: 'command-code' }, { seq: 2, role: 'user', modelMessages: [{ role: 'user', content: 'Obrigado' }] }] as StoredTurnMessages[] }
}

async function firstRequestOf(stored: StoredTurnMessages[], policyProvider: string) {
  const api = provider([sse(chunk({ content: 'De nada.' }), chunk({}, 'stop'))])
  await run(api.model, buildHistory(withReasoningPolicy(stored, policyProvider), null) as ModelMessage[])
  return api.bodies[0]!
}

describe('racioc\u00ednio dos turnos passados e o prefixo do cache', () => {
  it('mesmo provedor: a 1\u00aa requisi\u00e7\u00e3o do turno N+1 come\u00e7a exatamente com a \u00faltima do turno N (racioc\u00ednio e resultado inclusos)', async () => {
    const { lastRequest, stored } = await turnN()
    // A \u00faltima etapa do turno N reenviou o racioc\u00ednio e o resultado grande da ferramenta.
    expect(JSON.stringify(lastRequest.messages)).toContain('reasoning_content')
    expect(JSON.stringify(lastRequest.messages)).toContain(BIG.slice(0, 200))
    const next = await firstRequestOf(stored, 'command-code')
    expect(next.messages.slice(0, lastRequest.messages.length)).toEqual(lastRequest.messages)
  })

  it('controle: tirar o racioc\u00ednio (Anthropic ou outro provedor) diverge antes do resultado grande', async () => {
    const { lastRequest, stored } = await turnN()
    for (const other of ['anthropic', 'gemini']) {
      const next = await firstRequestOf(stored, other)
      expect(next.messages.slice(0, lastRequest.messages.length)).not.toEqual(lastRequest.messages)
      expect(JSON.stringify(next.messages)).not.toContain('reasoning_content')
    }
  })
})
