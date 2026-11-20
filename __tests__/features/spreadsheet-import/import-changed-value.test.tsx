/** @vitest-environment happy-dom */

import React from 'react'
import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ImportChangedValue } from '@/features/spreadsheet-import/components/ImportChangedValue'

type Row = { nome: string; preco: number | null; antes?: Partial<{ nome: string; preco: number | null }> }

describe('ImportChangedValue', () => {
  it('mostra o valor anterior riscado só no campo que muda, anunciado ao leitor de tela', () => {
    const row: Row = { nome: 'Pneu', preco: 110, antes: { preco: 100 } }
    const { container } = render(
      <div>
        <ImportChangedValue item={row} field="nome" />
        <ImportChangedValue item={row} field="preco" format={(value) => (typeof value === 'number' ? `R$ ${value}` : null)} />
      </div>,
    )

    const struck = container.querySelectorAll('.line-through')
    expect(struck).toHaveLength(1)
    expect(struck[0]!.textContent).toBe('Valor atual: R$ 100')
    expect(container.textContent).toContain('R$ 110')
  })

  it('valor anterior vazio aparece como "vazio" e valor ausente como "—"', () => {
    const { container } = render(<ImportChangedValue item={{ nome: '', preco: null, antes: { nome: '' } } as Row} field="nome" />)
    expect(container.textContent).toBe('—Valor atual: vazio')
  })
})
