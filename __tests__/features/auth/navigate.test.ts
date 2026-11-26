/** @vitest-environment happy-dom */

import { afterEach, describe, expect, it, vi } from 'vitest'
import { navigateTo } from '@/features/auth/navigate'

afterEach(() => vi.restoreAllMocks())

describe('navegação depois de entrar (ZC-59)', () => {
  it('substitui a entrada da tela de entrada: o voltar não cai nela (laço com o middleware)', () => {
    const replace = vi.spyOn(window.location, 'replace').mockImplementation(() => undefined)
    const assign = vi.spyOn(window.location, 'assign').mockImplementation(() => undefined)
    navigateTo('/inicio')
    expect(replace).toHaveBeenCalledWith('/inicio')
    expect(assign).not.toHaveBeenCalled()
  })
})
