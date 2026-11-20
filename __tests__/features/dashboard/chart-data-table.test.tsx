/** @vitest-environment happy-dom */

import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { ChartDataTable } from '@/features/dashboard/components/charts/chart-utils'

afterEach(() => cleanup())

describe('tabela oculta dos gráficos', () => {
  it('fica dentro de um contêiner sr-only e sem <caption> (o título vazava flutuando sobre a tela)', () => {
    const { container } = render(<ChartDataTable caption="Taxa de resposta por campanha" rows={[{ label: 'CMP-0001', values: ['31%'] }]} />)
    const wrapper = container.querySelector('[data-chart-table]')!
    expect(wrapper.classList.contains('sr-only')).toBe(true)
    expect(container.querySelector('caption')).toBeNull()
    expect(wrapper.querySelector('table')!.getAttribute('aria-label')).toBe('Taxa de resposta por campanha')
    expect(wrapper.querySelector('[data-barra="CMP-0001"]')!.textContent).toContain('31%')
  })

  it('o sr-only (absoluto) fica preso a um ancestral relative: não estica a página nem faz o layout rolar', () => {
    const { container } = render(<ChartDataTable caption="Funil" rows={[]} />)
    const anchor = container.querySelector('[data-chart-table]')!.parentElement!
    expect(anchor.classList.contains('relative')).toBe(true)
    expect(anchor.classList.contains('overflow-hidden')).toBe(true)
  })
})
