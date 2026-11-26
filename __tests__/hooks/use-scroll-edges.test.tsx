/** @vitest-environment happy-dom */

import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useScrollEdges } from '@/hooks/useScrollEdges'

function Strip({ active }: { active: string }) {
  const { ref, edges } = useScrollEdges(active, '[aria-checked="true"]')
  return (
    <div>
      <div ref={ref} data-testid="strip">
        {['a', 'b', 'c'].map((item) => (
          <span key={item} aria-checked={item === active} data-testid={`item-${item}`}>
            {item}
          </span>
        ))}
      </div>
      <output data-testid="edges">{`${edges.start}-${edges.end}`}</output>
    </div>
  )
}

describe('useScrollEdges', () => {
  afterEach(() => vi.restoreAllMocks())

  it('indica as bordas com conteúdo escondido conforme a rolagem', () => {
    vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(500)
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(200)
    render(<Strip active="a" />)
    expect(screen.getByTestId('edges').textContent).toBe('false-true')
    const strip = screen.getByTestId('strip')
    strip.scrollLeft = 150
    fireEvent.scroll(strip)
    expect(screen.getByTestId('edges').textContent).toBe('true-true')
    strip.scrollLeft = 300
    fireEvent.scroll(strip)
    expect(screen.getByTestId('edges').textContent).toBe('true-false')
  })

  it('rola o item ativo até ficar visível quando ele muda', () => {
    const scrollIntoView = vi.fn()
    HTMLElement.prototype.scrollIntoView = scrollIntoView
    const { rerender } = render(<Strip active="a" />)
    rerender(<Strip active="c" />)
    expect(scrollIntoView.mock.contexts.at(-1)).toBe(screen.getByTestId('item-c'))
  })
})
