/** @vitest-environment happy-dom */

import { useState } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { OptionTabs } from '@/components/crm/option-tabs'

const OPTIONS = [
  { value: 'pf', label: 'Pessoa física' },
  { value: 'pj', label: 'Pessoa jurídica' },
] as const

function Harness({ onChange = vi.fn(), disabled = false }: { onChange?: (value: string) => void; disabled?: boolean }) {
  const [value, setValue] = useState<'pf' | 'pj'>('pj')
  return (
    <OptionTabs
      aria-label="Tipo de pessoa"
      options={OPTIONS}
      value={value}
      disabled={disabled}
      onChange={(next) => {
        setValue(next)
        onChange(next)
      }}
    />
  )
}

describe('OptionTabs', () => {
  it('marca a opção ativa com a cor do tema (primary) e troca ao clicar', () => {
    const onChange = vi.fn()
    render(<Harness onChange={onChange} />)
    const pj = screen.getByRole('radio', { name: 'Pessoa jurídica' })
    expect(pj.getAttribute('aria-checked')).toBe('true')
    expect(pj.classList.contains('bg-brand-bold')).toBe(true)

    fireEvent.click(screen.getByRole('radio', { name: 'Pessoa física' }))
    expect(onChange).toHaveBeenCalledWith('pf')
    expect(screen.getByRole('radio', { name: 'Pessoa física' }).getAttribute('aria-checked')).toBe('true')
  })

  it('setas do teclado navegam e selecionam; só a opção marcada entra na tabulação', () => {
    const onChange = vi.fn()
    render(<Harness onChange={onChange} />)
    const pj = screen.getByRole('radio', { name: 'Pessoa jurídica' })
    expect(pj.getAttribute('tabindex')).toBe('0')
    expect(screen.getByRole('radio', { name: 'Pessoa física' }).getAttribute('tabindex')).toBe('-1')
    fireEvent.keyDown(pj, { key: 'ArrowRight' })
    expect(onChange).toHaveBeenLastCalledWith('pf')
  })

  describe('opções que não cabem (celular, ZC-57)', () => {
    afterEach(() => vi.restoreAllMocks())

    it('rola na horizontal dentro do próprio seletor, sem quebrar nem encolher o rótulo', () => {
      render(<Harness />)
      const group = screen.getByRole('radiogroup', { name: 'Tipo de pessoa' })
      expect(group.classList.contains('overflow-x-auto')).toBe(true)
      expect(group.parentElement!.classList.contains('min-w-0')).toBe(true)
      for (const radio of screen.getAllByRole('radio')) {
        expect(radio.classList.contains('min-w-max')).toBe(true)
        expect(radio.classList.contains('whitespace-nowrap')).toBe(true)
        // Onde cabe, as opções continuam dividindo a largura igualmente.
        expect(radio.classList.contains('flex-1')).toBe(true)
      }
    })

    it('mostra o degradê do lado que tem opção escondida e rola a opção marcada até ficar visível', () => {
      vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(600)
      vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(300)
      vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(200)
      vi.spyOn(HTMLElement.prototype, 'offsetLeft', 'get').mockImplementation(function (this: HTMLElement) {
        return this.getAttribute('aria-checked') === 'true' ? 400 : 0
      })
      const scrollTo = vi.fn()
      HTMLElement.prototype.scrollTo = scrollTo as unknown as typeof HTMLElement.prototype.scrollTo
      const scrollIntoView = vi.fn()
      HTMLElement.prototype.scrollIntoView = scrollIntoView
      const { container } = render(<Harness />)
      expect(container.querySelector('[data-edge="end"]')).toBeTruthy()
      expect(container.querySelector('[data-edge="start"]')).toBeNull()
      // Só a faixa rola (a opção marcada termina em 600 px, a faixa mostra 300): a página não é rolada.
      expect(scrollTo.mock.calls[0]?.[0]).toMatchObject({ left: 300 })
      expect(scrollTo.mock.contexts[0]).toBe(screen.getByRole('radiogroup', { name: 'Tipo de pessoa' }))
      expect(scrollIntoView).not.toHaveBeenCalled()

      const group = screen.getByRole('radiogroup', { name: 'Tipo de pessoa' })
      group.scrollLeft = 300
      fireEvent.scroll(group)
      expect(container.querySelector('[data-edge="start"]')).toBeTruthy()
    })

    it('sem opção escondida, nenhum degradê e nenhuma rolagem', () => {
      const scrollTo = vi.fn()
      HTMLElement.prototype.scrollTo = scrollTo as unknown as typeof HTMLElement.prototype.scrollTo
      const { container } = render(<Harness />)
      expect(container.querySelector('[data-edge]')).toBeNull()
      expect(scrollTo).not.toHaveBeenCalled()
    })
  })

  it('desabilitado não troca a seleção', () => {
    const onChange = vi.fn()
    render(<Harness onChange={onChange} disabled />)
    fireEvent.click(screen.getByRole('radio', { name: 'Pessoa física' }))
    expect(onChange).not.toHaveBeenCalled()
  })
})
