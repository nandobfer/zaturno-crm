/** @vitest-environment happy-dom */

import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Card } from '@/components/zaturno/card'

/**
 * O happy-dom não calcula layout: o contrato do cabeçalho no celular (ZC-57) é conferido pelas classes. Com ação larga
 * ("Total possível 120 · 5 ativos", "Baixar modelo + Importar planilha"), abaixo de 640 px as ações descem para a
 * linha de baixo em vez de espremer o título; acima disso, nada muda.
 */
describe('Card — cabeçalho no celular (ZC-57)', () => {
  it('as ações quebram para a linha de baixo só abaixo de sm, com o título reservando 12rem', () => {
    render(
      <Card title="Empresa alvo ideal" description="O que faz uma empresa ser boa cliente." actions={<span>Total possível 120 · 5 ativos</span>}>
        corpo
      </Card>,
    )
    const header = screen.getByRole('heading', { name: 'Empresa alvo ideal' }).closest('header')!
    expect(header.classList.contains('max-sm:flex-wrap')).toBe(true)
    expect(header.classList.contains('flex-wrap')).toBe(false)
    const titleColumn = header.firstElementChild!
    expect(titleColumn.classList.contains('max-sm:flex-[1_1_12rem]')).toBe(true)
    expect(titleColumn.classList.contains('min-w-0')).toBe(true)
    expect(screen.getByText('Total possível 120 · 5 ativos').parentElement!.classList.contains('shrink-0')).toBe(true)
  })
})
