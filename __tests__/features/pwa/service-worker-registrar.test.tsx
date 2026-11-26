/** @vitest-environment happy-dom */
import React from 'react'
import { cleanup, render, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ServiceWorkerRegistrar } from '@/features/pwa/components/ServiceWorkerRegistrar'

/** Registro do service worker do app instalável (ZC-49): só no navegador com suporte e só em produção. */

function stubServiceWorker(registrations: Array<{ active: { scriptURL: string } | null; unregister: () => Promise<boolean> }> = []) {
  const container = { register: vi.fn(async () => ({})), getRegistrations: vi.fn(async () => registrations) }
  Object.defineProperty(navigator, 'serviceWorker', { value: container, configurable: true })
  return container
}

afterEach(() => {
  cleanup()
  vi.unstubAllEnvs()
  Reflect.deleteProperty(navigator, 'serviceWorker')
})

describe('ServiceWorkerRegistrar', () => {
  it('em produção: registra /sw.js com a versão, no escopo do app inteiro e sem cache HTTP do arquivo', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    const container = stubServiceWorker()
    render(<ServiceWorkerRegistrar version="b1.abc" />)
    await waitFor(() => expect(container.register).toHaveBeenCalledWith('/sw.js?v=b1.abc', { scope: '/', updateViaCache: 'none' }))
  })

  it('nova versão (deploy ou troca no Tema): registra a URL nova', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    const container = stubServiceWorker()
    const { rerender } = render(<ServiceWorkerRegistrar version="b1.abc" />)
    rerender(<ServiceWorkerRegistrar version="b2.def" />)
    await waitFor(() => expect(container.register).toHaveBeenLastCalledWith('/sw.js?v=b2.def', { scope: '/', updateViaCache: 'none' }))
  })

  it('navegador sem service worker: nada acontece (o app segue funcionando)', () => {
    vi.stubEnv('NODE_ENV', 'production')
    expect(() => render(<ServiceWorkerRegistrar version="b1.abc" />)).not.toThrow()
  })

  it('fora de produção: não registra e remove o /sw.js que tenha sobrado, sem tocar em outros', async () => {
    const ours = { active: { scriptURL: 'http://localhost:3000/sw.js?v=b1' }, unregister: vi.fn(async () => true) }
    const other = { active: { scriptURL: 'http://localhost:3000/outro-worker.js' }, unregister: vi.fn(async () => true) }
    const container = stubServiceWorker([ours, other])
    render(<ServiceWorkerRegistrar version="b1.abc" />)
    await waitFor(() => expect(ours.unregister).toHaveBeenCalled())
    expect(other.unregister).not.toHaveBeenCalled()
    expect(container.register).not.toHaveBeenCalled()
  })
})
