/** @vitest-environment happy-dom */

import React, { useState } from 'react'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

// Os ícones fora dos apelidos carregam sob demanda; aqui viram um svg com o nome, sem import dinâmico.
vi.mock('lucide-react/dynamic', () => ({
  DynamicIcon: ({ name, ...props }: { name: string } & Record<string, unknown>) => <svg data-icon-name={name} aria-hidden={props['aria-hidden'] as boolean} />,
}))

import { CompanyIconPicker } from '@/features/companies/components/theme/CompanyIconPicker'
import { COMPANY_ICON_OPTIONS } from '@/features/companies/utils/company-icon-search'

function Harness({ initial, onChange = () => {} }: { initial: string; onChange?: (value: string) => void }) {
  const [value, setValue] = useState(initial)
  return (
    <>
      <span id="icone-label">Ícone</span>
      <CompanyIconPicker
        value={value}
        onChange={(next) => {
          setValue(next)
          onChange(next)
        }}
        aria-labelledby="icone-label"
      />
    </>
  )
}

const group = () => screen.getByRole('radiogroup', { name: 'Ícone' })
const search = (term: string) => fireEvent.change(screen.getByLabelText('Buscar ícone'), { target: { value: term } })
const checked = () => within(group()).getAllByRole('radio').filter((radio) => radio.getAttribute('aria-checked') === 'true')

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('seletor de ícone da empresa (ZC-22)', () => {
  it('mostra poucos por vez (grade virtualizada) e o apelido gravado marca o ícone dele', () => {
    // A janela da grade (4 linhas de 48px): sem medida, o TanStack Virtual não monta linha nenhuma no happy-dom.
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ width: 384, height: 192, top: 0, left: 0, right: 384, bottom: 192, x: 0, y: 0, toJSON: () => ({}) })
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(192)
    render(<Harness initial="predio" />)
    const radios = within(group()).getAllByRole('radio')
    expect(radios.length).toBeGreaterThan(8)
    expect(radios.length).toBeLessThan(400)
    expect(checked().map((radio) => radio.getAttribute('aria-label'))).toEqual(['Prédio'])
    expect(screen.getByTestId('company-icon-current').textContent).toContain('Prédio')
  })

  it('ícone gravado no meio do catálogo: a grade abre nele e sempre há uma (e só uma) parada de Tab montada', async () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ width: 384, height: 192, top: 0, left: 0, right: 384, bottom: 192, x: 0, y: 0, toJSON: () => ({}) })
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(192)
    render(<Harness initial="zap" />)
    const scroller = group().parentElement!
    await waitFor(() => expect(scroller.scrollTop).toBeGreaterThan(0))
    const stops = within(group()).getAllByRole('radio').filter((radio) => radio.getAttribute('tabindex') === '0')
    expect(stops).toHaveLength(1)
  })

  it('com outra largura (12 colunas), a rolagem inicial usa as colunas medidas, não as 8 padrão', async () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ width: 600, height: 192, top: 0, left: 0, right: 600, bottom: 192, x: 0, y: 0, toJSON: () => ({}) })
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(192)
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(600)
    render(<Harness initial="zap" />)
    const index = COMPANY_ICON_OPTIONS.findIndex((option) => option.name === 'zap')
    const scroller = group().parentElement!
    await waitFor(() => expect(scroller.scrollTop).toBe(Math.floor(index / 12) * 48))
    expect(Math.floor(index / 12)).not.toBe(Math.floor(index / 8))
    // O navegador avisa a rolagem por evento; o happy-dom não, então o teste dispara.
    fireEvent.scroll(scroller)
    await waitFor(() => expect(within(group()).getAllByRole('radio').some((radio) => radio.getAttribute('data-icon-option') === 'zap')).toBe(true))
  })

  it('rolou para longe do escolhido: a parada de Tab passa ao primeiro botão montado', () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ width: 384, height: 192, top: 0, left: 0, right: 384, bottom: 192, x: 0, y: 0, toJSON: () => ({}) })
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(192)
    render(<Harness initial="zap" />)
    const scroller = group().parentElement!
    scroller.scrollTop = 0
    fireEvent.scroll(scroller)
    const radios = within(group()).getAllByRole('radio')
    expect(radios.some((radio) => radio.getAttribute('data-icon-option') === 'zap')).toBe(false)
    expect(radios.filter((radio) => radio.getAttribute('tabindex') === '0').map((radio) => radio.getAttribute('data-icon-option'))).toEqual([radios[0]!.getAttribute('data-icon-option')])
  })

  it('busca nova volta a lista ao topo (os mais relevantes à vista)', () => {
    render(<Harness initial="predio" />)
    const scroller = group().parentElement!
    scroller.scrollTop = 480
    search('ab')
    expect(scroller.scrollTop).toBe(0)
  })

  it('a busca filtra pelo nome em pt-BR e anuncia a quantidade', () => {
    render(<Harness initial="predio" />)
    search('caminhão')
    const labels = within(group()).getAllByRole('radio').map((radio) => radio.getAttribute('aria-label'))
    expect(labels[0]).toBe('Caminhão')
    expect(screen.getByText(/^\d+ ícones?$/)).toBeTruthy()
  })

  it('clicar escolhe um ícone novo (nome do lucide) e ele fica aria-checked', () => {
    const onChange = vi.fn()
    render(<Harness initial="predio" onChange={onChange} />)
    search('rocket')
    fireEvent.click(within(group()).getAllByRole('radio')[0]!)
    expect(onChange).toHaveBeenCalledWith('rocket')
    expect(checked()[0]!.getAttribute('data-icon-option')).toBe('rocket')
    expect(screen.getByTestId('company-icon-current').textContent).toContain('Rocket')
  })

  it('setas trocam a escolha dentro do resultado da busca, de forma circular, e levam o foco', () => {
    const onChange = vi.fn()
    render(<Harness initial="trator" onChange={onChange} />)
    search('trator')
    const radios = within(group()).getAllByRole('radio')
    const tractor = radios.find((radio) => radio.getAttribute('data-icon-option') === 'tractor')!
    expect(tractor.getAttribute('tabindex')).toBe('0')
    const index = radios.indexOf(tractor)
    fireEvent.keyDown(tractor, { key: 'ArrowLeft' })
    const previous = radios[(index - 1 + radios.length) % radios.length]!.getAttribute('data-icon-option')
    expect(onChange).toHaveBeenLastCalledWith(previous)
    expect(document.activeElement?.getAttribute('data-icon-option')).toBe(previous)
  })

  it('escolha fora do filtro continua visível acima; sem resultado, aviso de vazio', () => {
    render(<Harness initial="trator" />)
    search('zzqqxxww')
    expect(screen.getByText('Nenhum ícone encontrado.')).toBeTruthy()
    expect(screen.queryByRole('radiogroup')).toBeNull()
    expect(screen.getByTestId('company-icon-current').textContent).toContain('Trator')
  })
})
