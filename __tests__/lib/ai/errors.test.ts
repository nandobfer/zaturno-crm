import { describe, expect, it } from 'vitest'
import { AiProviderError, describeAiError } from '@/lib/ai/errors'

/** Erro no formato do APICallError da AI SDK: o código HTTP fica em `statusCode`. */
const apiError = (statusCode: number, message: string) => Object.assign(new Error(message), { statusCode })

describe('mensagem pt-BR da falha do provedor de IA', () => {
  it('teto de gasto do Google (429 sem "429" na mensagem): limite de uso', () => {
    expect(describeAiError(apiError(429, 'Your billing account has exceeded its monthly spending cap.'))).toBe('Limite de uso do provedor de IA atingido')
  })

  it('401/403 pelo código: credencial recusada', () => {
    expect(describeAiError(apiError(403, 'Permission denied'))).toBe('Credencial recusada pelo provedor de IA')
  })

  it('sem código, continua lendo a mensagem; erro próprio passa direto; o resto é genérico', () => {
    expect(describeAiError(new Error('Rate limit reached'))).toBe('Limite de uso do provedor de IA atingido')
    expect(describeAiError(new Error('The operation timed out'))).toBe('O provedor de IA não respondeu a tempo')
    expect(describeAiError(new AiProviderError('Escolha outro provedor'))).toBe('Escolha outro provedor')
    expect(describeAiError(apiError(500, 'Internal error'))).toBe('Falha do provedor de IA')
    expect(describeAiError('falhou')).toBe('Falha do provedor de IA')
  })
})
