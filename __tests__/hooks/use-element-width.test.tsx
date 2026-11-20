/** @vitest-environment happy-dom */

import React, { useRef } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
import { useElementWidth } from '@/hooks/useElementWidth'

const observers: Array<{ callback: () => void; disconnect: ReturnType<typeof vi.fn> }> = []
class FakeResizeObserver {
  disconnect = vi.fn()
  constructor(public callback: () => void) {
    observers.push(this)
  }
  observe() {}
}

function Probe() {
  const ref = useRef<HTMLDivElement>(null)
  const width = useElementWidth(ref)
  return <div ref={ref} data-testid="probe">{String(width)}</div>
}

afterEach(() => {
  cleanup()
  observers.length = 0
  vi.unstubAllGlobals()
})

describe('useElementWidth', () => {
  it('mede a largura e acompanha o ResizeObserver; encerra ao desmontar', () => {
    vi.stubGlobal('ResizeObserver', FakeResizeObserver)
    let width = 900
    const spy = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => width)
    const { unmount } = render(<Probe />)
    expect(screen.getByTestId('probe').textContent).toBe('900')
    width = 700
    act(() => observers[0].callback())
    expect(screen.getByTestId('probe').textContent).toBe('700')
    unmount()
    expect(observers[0].disconnect).toHaveBeenCalled()
    spy.mockRestore()
  })
})
