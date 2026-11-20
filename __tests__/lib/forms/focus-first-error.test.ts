/** @vitest-environment happy-dom */

import { afterEach, describe, expect, it, vi } from 'vitest'
import { findFirstInvalid, focusFirstError, focusInvalid } from '@/lib/forms/focus-first-error'

afterEach(() => {
  document.body.innerHTML = ''
  vi.useRealTimers()
})

function mount(html: string): HTMLElement {
  const root = document.createElement('form')
  root.innerHTML = html
  document.body.appendChild(root)
  return root
}

describe('foco no primeiro erro (#76)', () => {
  it('foca o primeiro campo inválido na ordem da tela e rola até ele', () => {
    const root = mount('<input id="a" /><input id="b" aria-invalid="true" /><input id="c" aria-invalid="true" />')
    const scroll = vi.fn()
    ;(root.querySelector('#b') as HTMLElement).scrollIntoView = scroll
    expect(focusInvalid(root)).toBe(true)
    expect(document.activeElement?.id).toBe('b')
    expect(scroll).toHaveBeenCalledWith(expect.objectContaining({ block: 'center' }))
  })

  it('num grupo inválido (chips, listas), foca o controle dentro dele', () => {
    const root = mount('<div data-invalid="true"><span>Perfis</span><button type="button" id="perfil">Vendedor</button></div><input aria-invalid="true" />')
    expect(findFirstInvalid(root)?.id).toBe('perfil')
  })

  it('sem erro não faz nada (e não quebra sem scrollIntoView, como no jsdom)', () => {
    const root = mount('<input id="a" />')
    expect(focusInvalid(root)).toBe(false)
    expect(document.activeElement).toBe(document.body)
  })

  it('espera o campo aparecer (troca de aba animada) antes de focar', async () => {
    const root = mount('<input id="a" />')
    focusFirstError(root)
    const late = document.createElement('input')
    late.id = 'tarde'
    late.setAttribute('aria-invalid', 'true')
    root.appendChild(late)
    await vi.waitFor(() => expect(document.activeElement?.id).toBe('tarde'))
  })
})
