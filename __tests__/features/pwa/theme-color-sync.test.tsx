/** @vitest-environment happy-dom */
import React from 'react'
import { cleanup, render, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ThemeColorSync } from '@/features/pwa/components/ThemeColorSync'

/** Cor da barra do sistema acompanhando a troca de tema sem recarregar (ZC-49). */

const colors = { light: '#0a2a20', dark: '#101820' }
const meta = () => document.querySelector('meta[name="theme-color"]')!

beforeEach(() => {
  const tag = document.createElement('meta')
  tag.setAttribute('name', 'theme-color')
  tag.setAttribute('content', colors.dark)
  document.head.appendChild(tag)
  document.documentElement.dataset.themeMode = 'dark'
})

afterEach(() => {
  cleanup()
  meta()?.remove()
  delete document.documentElement.dataset.themeMode
})

describe('ThemeColorSync', () => {
  it('trocar o tema no <html> atualiza a cor da barra do sistema', async () => {
    render(<ThemeColorSync colors={colors} />)
    expect(meta().getAttribute('content')).toBe(colors.dark)
    document.documentElement.dataset.themeMode = 'light'
    await waitFor(() => expect(meta().getAttribute('content')).toBe(colors.light))
    document.documentElement.dataset.themeMode = 'dark'
    await waitFor(() => expect(meta().getAttribute('content')).toBe(colors.dark))
  })

  it('ZC-79: o antigo "Padrão" não é mais um modo e não altera a cor', async () => {
    render(<ThemeColorSync colors={colors} />)
    document.documentElement.dataset.themeMode = 'default'
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(meta().getAttribute('content')).toBe(colors.dark)
  })

  it('valor de tema desconhecido não altera a cor', async () => {
    render(<ThemeColorSync colors={colors} />)
    document.documentElement.dataset.themeMode = 'neon'
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(meta().getAttribute('content')).toBe(colors.dark)
  })
})
