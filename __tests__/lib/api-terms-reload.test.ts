/** @vitest-environment happy-dom */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AxiosError, AxiosHeaders, type InternalAxiosRequestConfig } from 'axios'

import { api } from '@/lib/api'

const reload = vi.fn()

/** Roda a resposta de erro pelos interceptadores do cliente (sem rede). */
function failWith(code: string) {
  const config = { headers: new AxiosHeaders() } as InternalAxiosRequestConfig
  const error = new AxiosError('403', 'ERR_BAD_REQUEST', config, undefined, { status: 403, statusText: 'Forbidden', headers: {}, config, data: { success: false, error: 'x', code } })
  const handlers = (api.interceptors.response as unknown as { handlers: Array<{ rejected?: (e: unknown) => unknown }> }).handlers
  return Promise.allSettled(handlers.map((handler) => handler.rejected?.(error)))
}

beforeEach(() => {
  window.sessionStorage.clear()
  vi.stubGlobal('location', { ...window.location, reload })
})
afterEach(() => {
  vi.unstubAllGlobals()
  reload.mockClear()
})

describe('aceite dos termos pendente na tela aberta (ZC-9)', () => {
  it('a primeira API barrada recarrega a página uma vez; outras recusas na mesma janela de 30 s não recarregam de novo', async () => {
    await failWith('TERMS_ACCEPTANCE_REQUIRED')
    await failWith('TERMS_ACCEPTANCE_REQUIRED')
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('outros 403 não recarregam', async () => {
    await failWith('FORBIDDEN')
    expect(reload).not.toHaveBeenCalled()
  })
})
