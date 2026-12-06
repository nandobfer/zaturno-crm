/** @vitest-environment happy-dom */

import { useState } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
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

    /** Faixa de 300 px na tela; a opção marcada em `item` (coordenadas da tela, já com a rolagem atual descontada). */
    function mockStrip(scrollLeft: number, item: { left: number; right: number }) {
      vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(900)
      vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(300)
      vi.spyOn(HTMLElement.prototype, 'scrollLeft', 'get').mockReturnValue(scrollLeft)
      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
        const rect = this.getAttribute('role') === 'radiogroup' ? { left: 0, right: 300 } : this.getAttribute('aria-checked') === 'true' ? item : { left: 0, right: 0 }
        return { ...rect, top: 0, bottom: 30, width: rect.right - rect.left, height: 30, x: rect.left, y: 0, toJSON: () => ({}) } as DOMRect
      })
      const scrollTo = vi.fn()
      HTMLElement.prototype.scrollTo = scrollTo as unknown as typeof HTMLElement.prototype.scrollTo
      return scrollTo
    }

    it('mostra o degradê do lado que tem opção escondida e rola só a faixa até a opção marcada', () => {
      const scrollTo = mockStrip(0, { left: 400, right: 600 })
      const scrollIntoView = vi.fn()
      HTMLElement.prototype.scrollIntoView = scrollIntoView
      const { container } = render(<Harness />)
      expect(container.querySelector('[data-edge="end"]')).toBeTruthy()
      expect(container.querySelector('[data-edge="start"]')).toBeNull()
      // A opção termina 300 px depois do fim visível: rola 300. A página não é rolada.
      expect(scrollTo.mock.calls[0]?.[0]).toMatchObject({ left: 300 })
      expect(scrollTo.mock.contexts[0]).toBe(screen.getByRole('radiogroup', { name: 'Tipo de pessoa' }))
      expect(scrollIntoView).not.toHaveBeenCalled()
    })

    it('já rolada, soma só o que falta para a opção aparecer (à direita e à esquerda)', () => {
      // Conteúdo: opção em 600..800; com a faixa em 200, ela aparece em 400..600 — precisa ir a 500.
      const right = mockStrip(200, { left: 400, right: 600 })
      render(<Harness />)
      expect(right.mock.calls[0]?.[0]).toMatchObject({ left: 500 })
      cleanup()
      vi.restoreAllMocks()

      // Opção em 50..250 do conteúdo com a faixa em 200: aparece em -150..50 — volta para 50.
      const left = mockStrip(200, { left: -150, right: 50 })
      render(<Harness />)
      expect(left.mock.calls[0]?.[0]).toMatchObject({ left: 50 })
    })

    it('a opção marcada já visível não rola nada', () => {
      const scrollTo = mockStrip(200, { left: 50, right: 250 })
      render(<Harness />)
      expect(scrollTo).not.toHaveBeenCalled()
    })

    it('o degradê do início aparece ao rolar', () => {
      vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(600)
      vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(300)
      const { container } = render(<Harness />)
      const group = screen.getByRole('radiogroup', { name: 'Tipo de pessoa' })
      group.scrollLeft = 300
      fireEvent.scroll(group)
      expect(container.querySelector('[data-edge="start"]')).toBeTruthy()
    })

    it('largura, encolhimento e exibição de quem usa valem na raiz (o item do layout); o acabamento, no grupo', () => {
      render(
        <OptionTabs aria-label="Filtro" options={OPTIONS} value="pf" onChange={vi.fn()} className="h-9 w-full shrink-0 items-center py-0.5 sm:w-auto hidden md:flex [&>button]:px-3" />,
      )
      const group = screen.getByRole('radiogroup', { name: 'Filtro' })
      const root = group.parentElement!
      for (const token of ['w-full', 'shrink-0', 'sm:w-auto', 'hidden', 'md:flex']) expect(root.classList.contains(token)).toBe(true)
      // O grupo só preenche a raiz (`w-full` próprio): nunca recebe a largura, o encolhimento nem a exibição de quem usa.
      for (const token of ['shrink-0', 'sm:w-auto', 'hidden', 'md:flex']) expect(group.classList.contains(token)).toBe(false)
      for (const token of ['h-9', 'items-center', 'py-0.5', '[&>button]:px-3']) {
        expect(group.classList.contains(token)).toBe(true)
        expect(root.classList.contains(token)).toBe(false)
      }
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

describe('OptionTabs — ponto de entrada do Tab (ZC-85)', () => {
  const tabStop = () => screen.getAllByRole('radio').filter((radio) => radio.getAttribute('tabindex') === '0').map((radio) => radio.textContent)
  const options = [
    { value: 'exa', label: 'Exa.ai', disabled: true },
    { value: 'nativo', label: 'Nativo' },
  ]

  it('valor marcado travado ou vazio: entra pela primeira op\u00e7\u00e3o habilitada, mantendo o valor marcado', () => {
    render(<OptionTabs aria-label="Motor" options={options} value="exa" onChange={vi.fn()} />)
    expect(tabStop()).toEqual(['Nativo'])
    expect(screen.getByRole('radio', { name: 'Exa.ai' }).getAttribute('aria-checked')).toBe('true')
    cleanup()
    render(<OptionTabs aria-label="Motor" options={options} value="" onChange={vi.fn()} />)
    expect(tabStop()).toEqual(['Nativo'])
  })

  it('valor marcado habilitado continua sendo o ponto de entrada', () => {
    render(<OptionTabs aria-label="Motor" options={options} value="nativo" onChange={vi.fn()} />)
    expect(tabStop()).toEqual(['Nativo'])
    cleanup()
    render(<OptionTabs aria-label="Tipo" options={[...OPTIONS]} value="pj" onChange={vi.fn()} />)
    expect(tabStop()).toEqual(['Pessoa jur\u00eddica'])
  })
})
