import { describe, expect, it } from 'vitest'
import { AiProviderError } from '@/lib/ai/errors'
import { AiKeysExhaustedError, isKeyFailureStatus, keyFailuresMessage, keysExhaustedFrom, rotateFrom } from '@/lib/ai/key-rotation'

describe('rodízio das chaves (módulo puro)', () => {
  it('gira a lista a partir do cursor, em círculo (cursor grande ou negativo)', () => {
    expect(rotateFrom(['a', 'b', 'c'], 0)).toEqual(['a', 'b', 'c'])
    expect(rotateFrom(['a', 'b', 'c'], 1)).toEqual(['b', 'c', 'a'])
    expect(rotateFrom(['a', 'b', 'c'], 5)).toEqual(['c', 'a', 'b'])
    expect(rotateFrom(['a', 'b', 'c'], -1)).toEqual(['c', 'a', 'b'])
    expect(rotateFrom([], 3)).toEqual([])
  })

  it('só recusa, falta de saldo e limite contam como falha da chave; 5xx e 400 não', () => {
    expect([401, 402, 403, 429].every(isKeyFailureStatus)).toBe(true)
    expect([200, 400, 404, 500, 503, 529].some(isKeyFailureStatus)).toBe(false)
  })

  it('mensagem em pt-BR com o nome e o motivo de cada chave', () => {
    expect(keyFailuresMessage('OpenAI', [{ name: 'Pessoal', status: 401 }, { name: 'Trabalho', status: 429 }, { name: 'Sem saldo', status: 402 }])).toBe(
      'Todas as chaves em uso do OpenAI falharam: “Pessoal” (HTTP 401, chave recusada), “Trabalho” (HTTP 429, limite ou cota), “Sem saldo” (HTTP 402, sem saldo ou cota).',
    )
  })

  it('o erro de chaves esgotadas é um AiProviderError e é achado mesmo embrulhado pela SDK', () => {
    const exhausted = new AiKeysExhaustedError('todas falharam', [{ name: 'A', status: 401 }], 'key_aaaaaaaaaaaaaaaaaa')
    expect(exhausted).toBeInstanceOf(AiProviderError)
    expect(keysExhaustedFrom(exhausted)).toBe(exhausted)
    expect(keysExhaustedFrom(new Error('sdk', { cause: exhausted }))).toBe(exhausted)
    expect(keysExhaustedFrom(new Error('outra'))).toBeNull()
  })
})
