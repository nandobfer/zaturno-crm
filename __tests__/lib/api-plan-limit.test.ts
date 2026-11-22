/** @vitest-environment happy-dom */

import { describe, expect, it, vi } from 'vitest'
import { AxiosError, AxiosHeaders, type InternalAxiosRequestConfig } from 'axios'

import { api, PLAN_LIMIT_EVENT } from '@/lib/api'

/** Roda a resposta de erro pelos interceptadores do cliente (sem rede). */
function failWith(code: string, details?: unknown) {
  const config = { headers: new AxiosHeaders() } as InternalAxiosRequestConfig
  const data = { success: false, error: 'Seu plano Lua permite 10 clientes cadastrados. Para continuar, melhore o seu plano.', code, details }
  const error = new AxiosError('409', 'ERR_BAD_REQUEST', config, undefined, { status: 409, statusText: 'Conflict', headers: {}, config, data })
  const handlers = (api.interceptors.response as unknown as { handlers: Array<{ rejected?: (e: unknown) => unknown }> }).handlers
  return Promise.allSettled(handlers.map((handler) => handler.rejected?.(error)))
}

describe('bloqueio pelo limite do plano em qualquer tela (ZC-12)', () => {
  it('409 PLAN_LIMIT_REACHED dispara o aviso com o texto e os detalhes; outros 409 não', async () => {
    const listener = vi.fn()
    window.addEventListener(PLAN_LIMIT_EVENT, listener)
    await failWith('PLAN_LIMIT_REACHED', { feature: 'clientes', saldo: 0 })
    expect(listener).toHaveBeenCalledTimes(1)
    expect((listener.mock.calls[0]![0] as CustomEvent).detail).toEqual({ message: 'Seu plano Lua permite 10 clientes cadastrados. Para continuar, melhore o seu plano.', details: { feature: 'clientes', saldo: 0 } })
    await failWith('VERSION_CONFLICT')
    expect(listener).toHaveBeenCalledTimes(1)
    window.removeEventListener(PLAN_LIMIT_EVENT, listener)
  })
})
