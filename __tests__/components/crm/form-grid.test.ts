import { describe, expect, it } from 'vitest'
import { FORM_GRID, FORM_GRID_3, FORM_GRID_COMPACT, FORM_GRID_WIDE } from '@/components/crm/form-grid'

describe('form-grid (campos ocupam toda a largura)', () => {
  it('todas as grades têm 2 colunas e esticam o último campo sozinho na linha inteira', () => {
    for (const grid of [FORM_GRID, FORM_GRID_COMPACT, FORM_GRID_WIDE]) {
      expect(grid).toContain('sm:grid-cols-2')
      expect(grid).toContain('sm:[&>*:last-child:nth-child(odd)]:col-span-2')
      expect(grid).not.toMatch(/max-w-/)
    }
  })

  it('grade de 3 colunas divide a linha a partir de sm (um campo por linha abaixo)', () => {
    expect(FORM_GRID_3).toContain('sm:grid-cols-3')
    expect(FORM_GRID_3).not.toMatch(/max-w-/)
    expect(FORM_GRID_3).not.toContain('sm:grid-cols-2')
  })

  it('no celular, todas as grades usam uma coluna minmax(0,1fr): conteúdo longo não alarga a grade', () => {
    for (const grid of [FORM_GRID, FORM_GRID_COMPACT, FORM_GRID_WIDE, FORM_GRID_3]) {
      expect(grid).toContain('grid-cols-1')
    }
    // `grid-cols-1` do Tailwind é `repeat(1, minmax(0, 1fr))`; nenhuma grade mantém a coluna implícita `auto`.
    expect(FORM_GRID_3.split(/\s+/).filter((token) => token.startsWith('grid-cols-'))).toEqual(['grid-cols-1'])
  })
})
