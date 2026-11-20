/** @vitest-environment happy-dom */

import React, { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'

vi.mock('framer-motion', () => framerMotionMock())
// Select nativo no lugar do Radix (que não abre no happy-dom).
vi.mock('@/components/zaturno/select', () => ({
  Select: ({ label, value, onValueChange, options }: { label: string; value?: string; onValueChange: (value: string) => void; options: { value: string; label: string }[] }) => (
    <select aria-label={label} value={value ?? ''} onChange={(event) => onValueChange(event.target.value)}>
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  ),
}))

import { OfferLinesEditor } from '@/features/offers/components/shared/OfferLinesEditor'
import { OfferUfPriceTable } from '@/features/offers/components/form/OfferUfPriceTable'
import type { OfferLine } from '@/features/offers/lines'
import type { OfferCondition } from '@/features/offers/hooks/useOfferConditions'

/** Grade de preços do produto na oferta por UF e condição (#267). */

const row = (uf: string, desde: string, valor: number | null) => ({ uf, desde, valor })
const product = {
  precosBase: [row('*', '2026-11-01', 1500), row('PR', '2026-11-01', 1600)],
  precosCondicoes: { '6x': [row('*', '2026-11-01', 270), row('PR', '2026-11-01', 280)] },
}
const conditions: OfferCondition[] = [{ chave: '6x', rotulo: '6X', parcelas: 6, valorInformado: 'parcela' }]
const periodo = { inicio: '2026-11-09', fim: '2026-11-30' }

function Harness({ initial, onChange }: { initial: OfferLine[]; onChange?: (linhas: OfferLine[]) => void }) {
  const [value, setValue] = useState(initial)
  return (
    <OfferLinesEditor
      value={value}
      onChange={(next) => {
        setValue(next)
        onChange?.(next)
      }}
      product={product}
      ufs={['PR', 'SC']}
      periodo={periodo}
      conditions={conditions}
      rotulos={{ '6x': '6X' }}
    />
  )
}

afterEach(cleanup)

describe('OfferLinesEditor', () => {
  it('mostra a tabela da condição como referência e onde vale a linha de Todas as UFs', () => {
    render(<Harness initial={[{ uf: '*', desconto: { tipo: 'percentual', valor: 10 }, condicoes: {} }]} />)
    expect(screen.getByText('Vale em PR, SC')).toBeTruthy()
    expect(screen.getByText(/Tabela: R\$\s270,00 a R\$\s280,00/)).toBeTruthy()
  })

  it('"Adicionar UF" cria a linha de uma UF da oferta, que tira essa UF da linha de Todas as UFs', () => {
    const changes: OfferLine[][] = []
    render(<Harness initial={[{ uf: '*', desconto: { tipo: 'percentual', valor: 10 }, condicoes: {} }]} onChange={(next) => changes.push(next)} />)
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar UF' }))
    expect(changes.at(-1)!.map((line) => line.uf)).toEqual(['*', 'PR'])
    expect(screen.getByText('Vale em SC')).toBeTruthy()
    // A linha nova começa sem desconto e sem parcela: erro até preencher algo.
    expect(within(screen.getByTestId('linha-PR')).getByRole('alert').textContent).toBe('Informe o desconto do à vista ou o valor de alguma condição')
  })

  it('à vista num seletor só: Tabela (sem desconto) ou %, R$ e Fixo com o valor; Fixo começa no preço da tabela', () => {
    const changes: OfferLine[][] = []
    render(<Harness initial={[{ uf: 'PR', desconto: { tipo: 'percentual', valor: 10 }, condicoes: { '6x': 250 } }]} onChange={(next) => changes.push(next)} />)
    // O preço que fica na oferta, como na linha do produto (com o cheio riscado).
    expect(screen.getByTestId('linha-PR').textContent?.replace(/ /g, ' ')).toContain('R$ 1.440,00')
    fireEvent.click(screen.getByRole('radio', { name: 'Preço da tabela, sem desconto' }))
    expect(changes.at(-1)![0]!.desconto).toBeNull()
    fireEvent.click(screen.getByRole('radio', { name: 'Preço promocional' }))
    expect(changes.at(-1)![0]!.desconto).toEqual({ tipo: 'preco_fixo', valor: 1600 })
  })

  it('"Tabela" no à vista mostra o preço da tabela da UF', () => {
    render(<Harness initial={[{ uf: 'PR', desconto: null, condicoes: { '6x': 250 } }]} />)
    expect(screen.getByTestId('linha-PR').textContent?.replace(/ /g, ' ')).toContain('R$ 1.600,00')
  })

  it('parcela em branco mostra a tabela no campo; "usar" preenche com ela (o menor das UFs da linha) para ajustar', () => {
    const changes: OfferLine[][] = []
    render(<Harness initial={[{ uf: 'PR', desconto: { tipo: 'percentual', valor: 10 }, condicoes: {} }]} onChange={(next) => changes.push(next)} />)
    const input = screen.getByLabelText('6X em PR') as HTMLInputElement
    expect(input.getAttribute('placeholder')).toBe('280,00')
    fireEvent.click(screen.getByRole('button', { name: 'Usar o valor da tabela em 6X' }))
    expect(changes.at(-1)![0]!.condicoes).toEqual({ '6x': 280 })
    expect(screen.queryByRole('button', { name: /Usar o valor da tabela/ })).toBeNull()
  })

  it('"Preço por UF" abre a mini tabela: UFs iguais numa linha, desconto e parcela da oferta ou da tabela', () => {
    const linhas: OfferLine[] = [
      { uf: '*', desconto: { tipo: 'percentual', valor: 10 }, condicoes: {} },
      { uf: 'PR', desconto: { tipo: 'preco_fixo', valor: 1420 }, condicoes: { '6x': 255 } },
    ]
    render(<OfferUfPriceTable product={product} ufs={['PR', 'RS', 'SC']} linhas={linhas} periodo={periodo} conditions={conditions} />)
    const toggle = screen.getByRole('button', { name: /Preço por UF/ })
    expect(toggle.textContent?.replace(/ /g, ' ')).toContain('3 UFs · R$ 1.350,00 a R$ 1.420,00')
    expect(screen.queryByRole('table')).toBeNull()
    fireEvent.click(toggle)
    const rows = screen.getAllByRole('row').map((row) => row.textContent?.replace(/ /g, ' '))
    // RS e SC usam Todas as UFs (1.500 − 10%); o 6X deles é o da tabela.
    expect(rows).toEqual(['UFTabelaNa ofertaDesconto6X', 'RS, SCR$ 1.500,00R$ 1.350,0010%R$ 270,00', 'PRR$ 1.600,00R$ 1.420,0011,3%R$ 255,00'])
  })

  it('"Aplicar % do à vista nas parcelas" preenche cada parcela com a tabela menos o desconto (editável depois)', () => {
    const changes: OfferLine[][] = []
    render(<Harness initial={[{ uf: 'PR', desconto: { tipo: 'percentual', valor: 10 }, condicoes: {} }]} onChange={(next) => changes.push(next)} />)
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar 10% do à vista nas parcelas' }))
    // 6X na tabela de PR: R$ 280,00 − 10%.
    expect(changes.at(-1)![0]!.condicoes).toEqual({ '6x': 252 })
  })

  it('com preço promocional o atalho usa o desconto equivalente; com "Tabela" no à vista ele não aparece', () => {
    const changes: OfferLine[][] = []
    render(<Harness initial={[{ uf: 'PR', desconto: { tipo: 'preco_fixo', valor: 1420 }, condicoes: {} }]} onChange={(next) => changes.push(next)} />)
    // 1.600 → 1.420 = 11,25%; 280 × 0,8875 = 248,50.
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar 11,25% do à vista nas parcelas' }))
    expect(changes.at(-1)![0]!.condicoes).toEqual({ '6x': 248.5 })
    fireEvent.click(screen.getByRole('radio', { name: 'Preço da tabela, sem desconto' }))
    expect(screen.queryByRole('button', { name: /do à vista nas parcelas/ })).toBeNull()
  })

  it('trocar a UF da linha mantém o mesmo card (sem desmontar e montar outro embaixo)', () => {
    const changes: OfferLine[][] = []
    render(<Harness initial={[{ uf: '*', desconto: { tipo: 'percentual', valor: 10 }, condicoes: {} }]} onChange={(next) => changes.push(next)} />)
    const item = screen.getByTestId('linha-*').closest('li')
    fireEvent.change(screen.getByLabelText('UF'), { target: { value: 'PR' } })
    expect(changes.at(-1)!.map((line) => line.uf)).toEqual(['PR'])
    expect(screen.getAllByRole('listitem')).toHaveLength(1)
    expect(screen.getByTestId('linha-PR').closest('li')).toBe(item)
  })

  it('parcela acima da tabela da UF aparece como erro da linha', () => {
    render(<Harness initial={[{ uf: 'PR', desconto: null, condicoes: { '6x': 290 } }]} />)
    expect(screen.getByRole('alert').textContent?.replace(/ /g, ' ')).toBe('6X: o valor (R$ 290,00) é maior que o da tabela em PR (R$ 280,00)')
  })
})
