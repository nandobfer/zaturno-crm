import { AxiosError, AxiosHeaders } from 'axios'
import { describe, expect, it, vi } from 'vitest'
import { applyServerFieldErrors, isFieldError, serverFieldErrors } from '@/lib/forms/server-errors'

function apiError(status: number, data: unknown): AxiosError {
  const config = { headers: new AxiosHeaders() }
  return new AxiosError('falha', String(status), config, null, { status, statusText: '', headers: {}, config, data })
}

const skuTaken = apiError(409, {
  success: false,
  error: 'Já existe um produto com o SKU QA-0001',
  code: 'SKU_TAKEN',
  details: { fieldErrors: [{ field: 'sku', reason: 'Já existe um produto com o SKU QA-0001' }] },
})

describe('erros de campo vindos do servidor (#76)', () => {
  it('aplica `details.fieldErrors` no campo e avisa que é erro de campo (sem toast)', () => {
    const setError = vi.fn()
    expect(isFieldError(skuTaken)).toBe(true)
    expect(applyServerFieldErrors(setError, skuTaken, ['sku', 'nome'])).toBe(true)
    expect(setError).toHaveBeenCalledWith('sku', { type: 'server', message: 'Já existe um produto com o SKU QA-0001' })
  })

  it('campo que o formulário não tem não é aplicado', () => {
    const setError = vi.fn()
    expect(applyServerFieldErrors(setError, skuTaken, ['nome'])).toBe(false)
    expect(setError).not.toHaveBeenCalled()
  })

  it('VALIDATION_ERROR do Zod vira erro por caminho, mas continua com toast', () => {
    const error = apiError(400, { success: false, error: 'Dados inválidos', code: 'VALIDATION_ERROR', details: [{ path: ['itens', 0, 'desconto', 'valor'], message: 'O desconto em % deve estar entre 0 e 100' }] })
    expect(serverFieldErrors(error)).toEqual([{ field: 'itens.0.desconto.valor', reason: 'O desconto em % deve estar entre 0 e 100' }])
    expect(isFieldError(error)).toBe(false)
  })

  it('falhas que não são de um campo (rede, 500) ficam no toast', () => {
    const setError = vi.fn()
    expect(applyServerFieldErrors(setError, new Error('Network Error'), ['sku'])).toBe(false)
    expect(isFieldError(apiError(500, { success: false, error: 'Erro interno. Tente novamente.' }))).toBe(false)
    expect(setError).not.toHaveBeenCalled()
  })
})
