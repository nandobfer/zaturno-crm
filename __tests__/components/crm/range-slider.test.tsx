/** @vitest-environment happy-dom */

import React, { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'

vi.mock('framer-motion', () => framerMotionMock())

import { RangeSlider, moveRangeThumb, type RangeCollision, type RangeValue } from '@/components/crm/range-slider'

afterEach(() => cleanup())

const opts = { min: 1, max: 10 }

describe('moveRangeThumb', () => {
  it('push: encostando, empurra o outro ponto (respeitando a distância mínima e os extremos)', () => {
    expect(moveRangeThumb([3, 6], 0, 8, opts)).toEqual({ value: [8, 9], active: 0 })
    expect(moveRangeThumb([3, 6], 1, 1, opts)).toEqual({ value: [1, 2], active: 1 })
    expect(moveRangeThumb([3, 6], 0, 10, { ...opts, minGap: 2 })).toEqual({ value: [8, 10], active: 0 })
  })

  it('swap: passa pelo outro ponto e troca de lugar; colado nele, fica onde está (sem tremer ao arrastar)', () => {
    const swap = { ...opts, collision: 'swap' as const }
    expect(moveRangeThumb([3, 6], 0, 8, swap)).toEqual({ value: [6, 8], active: 1 })
    expect(moveRangeThumb([5, 6], 0, 6, swap)).toEqual({ value: [5, 6], active: 0 })
    expect(moveRangeThumb([5, 6], 0, 6, { ...swap, jumpOver: true })).toEqual({ value: [6, 7], active: 1 })
  })
})

function Harness({ collision }: { collision: RangeCollision }) {
  const [value, setValue] = useState<RangeValue>([5, 6])
  return (
    <RangeSlider
      value={value}
      onChange={setValue}
      min={1}
      max={10}
      collision={collision}
      thumbs={[{ 'aria-label': 'De' }, { 'aria-label': 'Até' }]}
      formatValue={(v) => `${v} dias`}
      marks={[{ value: 1 }, { value: 10 }]}
    />
  )
}

const values = () => screen.getAllByRole('slider').map((el) => el.getAttribute('aria-valuenow'))

describe('RangeSlider', () => {
  it('push pelo teclado: o ponto empurra o outro; marca leva o ponto mais próximo', () => {
    render(<Harness collision="push" />)
    expect(screen.getByRole('slider', { name: 'De' }).getAttribute('aria-valuetext')).toBe('5 dias')
    fireEvent.keyDown(screen.getByRole('slider', { name: 'De' }), { key: 'ArrowRight' })
    expect(values()).toEqual(['6', '7'])
    fireEvent.click(screen.getByText('1'))
    expect(values()).toEqual(['1', '7'])
  })

  it('swap pelo teclado: salta o outro ponto e o foco acompanha o ponto que se moveu', () => {
    render(<Harness collision="swap" />)
    const from = screen.getByRole('slider', { name: 'De' })
    fireEvent.keyDown(from, { key: 'ArrowRight' })
    expect(values()).toEqual(['6', '7'])
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Até')
  })
})
