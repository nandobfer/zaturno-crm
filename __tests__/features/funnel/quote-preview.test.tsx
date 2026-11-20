/** @vitest-environment happy-dom */

import React from 'react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { QuotePreview } from '@/features/funnel/components/quotes/QuotePreview'
import { QUOTE_FOOTER } from '@/features/funnel/constants'
import { QUOTE_DOCUMENT } from '../../helpers/simulated-quote'

describe('QuotePreview — a cotação em tela, como no PDF', () => {
  it('empresa e filial da venda, cliente e contato, itens com o preço de tabela riscado, economia, validade e rodapé com o vendedor', () => {
    render(<QuotePreview quote={QUOTE_DOCUMENT} selo="Simulação" />)
    expect(screen.getByText('Venda por Maringá Centro · preços de PR')).toBeTruthy()
    expect(screen.getAllByText('Simulação').length).toBe(2)
    expect(screen.getByText('123.456.789-09')).toBeTruthy()
    expect(screen.getByText('MET-350 · Meteor 350')).toBeTruthy()
    expect(screen.getByText('Semana Royal')).toBeTruthy()
    const strike = screen.getByText(/24\.990,00/)
    expect(strike.classList.contains('line-through')).toBe(true)
    expect(screen.getByText(/Economia com ofertas: R\$\s990,00/)).toBeTruthy()
    expect(screen.getByText('Válida até 26/10/2026')).toBeTruthy()
    expect(screen.getByText(QUOTE_FOOTER)).toBeTruthy()
    expect(screen.getByText('Carlos Lima · (44) 99999-0000 · carlos@exemplo.com · Royal Enfield Maringá')).toBeTruthy()
  })

  it('sem vendedor, oferta nem validade: rodapé só com a empresa e sem preço riscado', () => {
    const quote = {
      ...QUOTE_DOCUMENT,
      itens: [{ ...QUOTE_DOCUMENT.itens[0]!, precoTabela: 24000, ofertaNome: null }],
      economia: 0,
      validade: null,
      vendedor: { nome: '', telefone: '', email: '' },
    }
    const { container } = render(<QuotePreview quote={quote} />)
    expect(container.querySelector('.line-through')).toBeNull()
    expect(screen.queryByText(/Economia com ofertas/)).toBeNull()
    expect(screen.queryByText(/Válida até/)).toBeNull()
    expect(screen.getAllByText('Royal Enfield Maringá').length).toBe(2)
  })
})
