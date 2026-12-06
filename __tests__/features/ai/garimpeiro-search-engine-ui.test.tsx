/** @vitest-environment happy-dom */

import React, { useState } from 'react'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { framerMotionMock } from '../../helpers/framer-motion'

vi.mock('framer-motion', () => framerMotionMock())

import { NATIVE_ENGINE_HINT, SearchEngineCard, type SearchEngineValue } from '@/features/ai/components/garimpeiro/SearchEngineCard'

/** ZC-85: card "Motor de busca" do Agente Garimpeiro — principal em abas, como o provedor, e motores de reserva. */

function Harness({ initial, exaConfigured = true }: { initial: SearchEngineValue; exaConfigured?: boolean }) {
  const [value, setValue] = useState(initial)
  return (
    <>
      <SearchEngineCard value={value} onChange={(patch) => setValue((current) => ({ ...current, ...patch }))} isConfigured={(id) => id !== 'exa' || exaConfigured} />
      <output data-testid="value">{JSON.stringify(value)}</output>
    </>
  )
}

const value = () => JSON.parse(screen.getByTestId('value').textContent!) as SearchEngineValue
const principal = () => screen.getByRole('radiogroup', { name: 'Motor de busca' })

afterEach(cleanup)

describe('SearchEngineCard', () => {
  it('escolhe o principal em abas e mostra a dica do Nativo quando ele está na lista', () => {
    render(<Harness initial={{ motorBusca: 'exa', motoresReserva: [] }} />)
    expect(screen.queryByText(NATIVE_ENGINE_HINT)).toBeNull()
    fireEvent.click(within(principal()).getByRole('radio', { name: 'Nativo' }))
    expect(value().motorBusca).toBe('nativo')
    expect(within(principal()).getByRole('radio', { name: 'Nativo' }).getAttribute('aria-checked')).toBe('true')
    expect(screen.getByText(NATIVE_ENGINE_HINT)).toBeTruthy()
    expect(screen.getByText('Sem reserva: se o motor principal falhar, a busca fica indisponível e a execução termina sem resultado.')).toBeTruthy()
  })

  it('adiciona reservas na ordem, escolhe o motor de cada uma e remove', () => {
    render(<Harness initial={{ motorBusca: 'nativo', motoresReserva: [] }} />)
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar fallback' }))
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar fallback' }))
    expect(screen.getAllByRole('group').map((group) => group.getAttribute('aria-label'))).toEqual(['1º fallback', '2º fallback'])
    expect(value().motoresReserva).toEqual([null, null])
    fireEvent.click(within(screen.getByRole('radiogroup', { name: 'Motor do 1º fallback' })).getByRole('radio', { name: 'Exa.ai' }))
    expect(value().motoresReserva).toEqual(['exa', null])
    fireEvent.click(screen.getByRole('button', { name: 'Remover 2º fallback' }))
    expect(value().motoresReserva).toEqual(['exa'])
  })

  it('Exa.ai sem chave: travado com o motivo, como o provedor, e o aviso aponta o motor a configurar', () => {
    render(<Harness initial={{ motorBusca: 'exa', motoresReserva: ['nativo'] }} exaConfigured={false} />)
    const exa = within(principal()).getByRole('radio', { name: 'Exa.ai: não configurado' })
    expect(exa.hasAttribute('disabled')).toBe(true)
    expect(screen.getByText(/O Exa.ai não está configurado em Integrações\./)).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Configurar o Exa.ai' }).getAttribute('href')).toContain('exa')
  })

  it('teclado com o Exa.ai sem chave: o Tab entra no Nativo (principal salvo travado e reserva vazia) e o Espaço escolhe', () => {
    render(<Harness initial={{ motorBusca: 'exa', motoresReserva: [] }} exaConfigured={false} />)
    const tabStops = (group: HTMLElement) => within(group).getAllByRole('radio').filter((radio) => radio.getAttribute('tabindex') === '0').map((radio) => radio.textContent)
    expect(tabStops(principal())).toEqual(['Nativo'])
    expect(within(principal()).getByRole('radio', { name: 'Exa.ai: não configurado' }).getAttribute('aria-checked')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar fallback' }))
    const reserva = screen.getByRole('radiogroup', { name: 'Motor do 1º fallback' })
    expect(tabStops(reserva)).toEqual(['Nativo'])
    const nativo = within(reserva).getByRole('radio', { name: 'Nativo' })
    nativo.focus()
    expect(document.activeElement).toBe(nativo)
    fireEvent.click(nativo)
    expect(value().motoresReserva).toEqual(['nativo'])
  })

  it('sem nenhum motor que possa funcionar, o aviso diz isso', () => {
    render(<Harness initial={{ motorBusca: 'exa', motoresReserva: [] }} exaConfigured={false} />)
    expect(screen.getByText(/e nenhum motor da lista pode funcionar/)).toBeTruthy()
  })
})
