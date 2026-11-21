import { describe, expect, it } from 'vitest'
import { classifyMetaFailure, failureMessage, isCredentialFailure } from '@/features/whatsapp/meta/failure-classifier'

describe('classifyMetaFailure', () => {
  it('códigos da tabela', () => {
    expect(classifyMetaFailure({ code: 131047 })).toMatchObject({ code: 'CUSTOMER_SERVICE_WINDOW_CLOSED', retryable: false, metaCode: 131047 })
    expect(classifyMetaFailure({ code: 130429, httpStatus: 400 })).toMatchObject({ code: 'RATE_LIMITED', retryable: true })
    expect(classifyMetaFailure({ code: 190, httpStatus: 401 })).toMatchObject({ code: 'CREDENTIALS_INVALID', retryable: false })
    expect(classifyMetaFailure({ code: 131042 })).toMatchObject({ code: 'PAYMENT_REQUIRED', retryable: false })
    expect(classifyMetaFailure({ code: 132015 })).toMatchObject({ code: 'TEMPLATE_ERROR', reason: 'Template pausado por baixa qualidade.', retryable: false })
  })

  it('regra da tabela vale mesmo com HTTP 5xx', () => {
    expect(classifyMetaFailure({ code: 131047, httpStatus: 500 }).retryable).toBe(false)
  })

  it('código 132xxx desconhecido é erro de template, com o detalhe da Meta como motivo', () => {
    expect(classifyMetaFailure({ code: 132999, details: 'Parâmetro inválido', title: 'T' })).toEqual({
      code: 'TEMPLATE_ERROR',
      reason: 'Parâmetro inválido',
      retryable: false,
      metaCode: 132999,
      metaTitle: 'T',
      metaDetails: 'Parâmetro inválido',
    })
  })

  it('código desconhecido com 5xx, 429 ou rede: Meta indisponível, repetível', () => {
    expect(classifyMetaFailure({ code: 999, httpStatus: 503 })).toMatchObject({ code: 'META_UNAVAILABLE', retryable: true })
    expect(classifyMetaFailure({ httpStatus: 429 })).toMatchObject({ code: 'META_UNAVAILABLE', retryable: true })
    expect(classifyMetaFailure({ network: true, message: 'ECONNRESET' })).toMatchObject({ code: 'META_UNAVAILABLE', retryable: true, reason: 'ECONNRESET' })
  })

  it('código desconhecido com 4xx: UNKNOWN definitivo, motivo vindo de details', () => {
    expect(classifyMetaFailure({ code: 555, httpStatus: 400, details: 'Causa real', message: 'Genérica' })).toMatchObject({ code: 'UNKNOWN', retryable: false, reason: 'Causa real' })
    expect(classifyMetaFailure(undefined)).toEqual({ code: 'UNKNOWN', reason: 'A Meta não informou o motivo da falha.', retryable: false })
  })
})

describe('failureMessage', () => {
  it('acrescenta "(Meta N)" quando há código', () => {
    expect(failureMessage(classifyMetaFailure({ code: 131042 }))).toBe('Problema de pagamento na conta do WhatsApp Business. (Meta 131042)')
    expect(failureMessage({ code: 'UNKNOWN', reason: 'Sem código', retryable: false })).toBe('Sem código')
  })

  it('isCredentialFailure identifica token recusado', () => {
    expect(isCredentialFailure(classifyMetaFailure({ code: 190 }))).toBe(true)
    expect(isCredentialFailure(classifyMetaFailure({ code: 131047 }))).toBe(false)
  })
})
