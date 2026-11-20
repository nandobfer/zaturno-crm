/** @vitest-environment happy-dom */

import React, { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useResizeHandle } from '@/features/conversations/hooks/useResizeHandle'
import { ColumnResizeHandle } from '@/features/conversations/components/client-panel/ColumnResizeHandle'

const bounds = { min: 320, max: 700 }

function Harness({ initial = 400, onReset = vi.fn() }: { initial?: number; onReset?: () => void }) {
  const [width, setWidth] = useState(initial)
  const handle = useResizeHandle({ width, bounds, onChange: setWidth, onReset })
  return <ColumnResizeHandle handle={handle} controls="painel-cliente" label="Redimensionar painel do cliente" />
}

const separator = () => screen.getByRole('separator', { name: 'Redimensionar painel do cliente' })
const value = () => Number(separator().getAttribute('aria-valuenow'))
const move = (clientX: number) => act(() => void window.dispatchEvent(Object.assign(new Event('pointermove'), { clientX })))
const release = () => act(() => void window.dispatchEvent(new Event('pointerup')))

afterEach(() => cleanup())

describe('divisor arrastável do painel do cliente (GO-DEV-900)', () => {
  it('arrastar para a esquerda alarga e para a direita estreita, dentro dos limites', () => {
    render(<Harness />)
    fireEvent.pointerDown(separator(), { clientX: 500, button: 0, pointerId: 1 })
    expect(separator().getAttribute('data-dragging')).toBe('true')
    move(400)
    expect(value()).toBe(500)
    move(-1000)
    expect(value()).toBe(700)
    move(1000)
    expect(value()).toBe(320)
    release()
    expect(separator().hasAttribute('data-dragging')).toBe(false)
    move(0)
    expect(value()).toBe(320)
  })

  it('funciona sem setPointerCapture no navegador', () => {
    render(<Harness />)
    const element = separator() as HTMLElement & { setPointerCapture?: unknown }
    Object.defineProperty(element, 'setPointerCapture', { value: undefined, configurable: true })
    fireEvent.pointerDown(element, { clientX: 500, button: 0, pointerId: 1 })
    move(450)
    expect(value()).toBe(450)
    release()
  })

  it('teclado: setas ±16 (Shift ±64), Home = máxima, End = mínima', () => {
    render(<Harness />)
    fireEvent.keyDown(separator(), { key: 'ArrowLeft' })
    expect(value()).toBe(416)
    fireEvent.keyDown(separator(), { key: 'ArrowRight', shiftKey: true })
    expect(value()).toBe(352)
    fireEvent.keyDown(separator(), { key: 'Home' })
    expect(value()).toBe(700)
    fireEvent.keyDown(separator(), { key: 'End' })
    expect(value()).toBe(320)
    fireEvent.keyDown(separator(), { key: 'ArrowRight' })
    expect(value()).toBe(320)
  })

  it('duplo clique volta à largura inicial e informa os limites a leitores de tela', () => {
    const onReset = vi.fn()
    render(<Harness onReset={onReset} />)
    fireEvent.doubleClick(separator())
    expect(onReset).toHaveBeenCalledTimes(1)
    expect(separator().getAttribute('aria-valuemin')).toBe('320')
    expect(separator().getAttribute('aria-valuemax')).toBe('700')
    expect(separator().getAttribute('aria-orientation')).toBe('vertical')
    expect(separator().getAttribute('tabindex')).toBe('0')
  })
})
