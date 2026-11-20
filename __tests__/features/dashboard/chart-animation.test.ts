/** @vitest-environment jsdom */

import { describe, expect, it, vi } from 'vitest'
import { renderHook } from '@testing-library/react'

const motion = vi.hoisted(() => ({ reduce: false }))
vi.mock('framer-motion', () => ({ useReducedMotion: () => motion.reduce }))

import { useChartAnimation } from '@/features/dashboard/components/charts/chart-utils'

describe('useChartAnimation (#78)', () => {
  it('anima em no máximo 0,3 s', () => {
    motion.reduce = false
    const { result } = renderHook(() => useChartAnimation())
    expect(result.current.isAnimationActive).toBe(true)
    expect(result.current.animationDuration).toBeLessThanOrEqual(300)
  })

  it('movimento reduzido: sem animação', () => {
    motion.reduce = true
    const { result } = renderHook(() => useChartAnimation())
    expect(result.current.isAnimationActive).toBe(false)
  })
})
