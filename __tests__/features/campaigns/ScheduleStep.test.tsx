/** @vitest-environment happy-dom */

import React, { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'

vi.mock('framer-motion', () => framerMotionMock())

import { ScheduleWindowField, scheduleWindowSummary, withStart, type ScheduleWindowValue } from '@/features/campaigns/components/wizard/schedule/ScheduleWindowField'
import { SchedulePlanView } from '@/features/campaigns/components/wizard/SchedulePlanView'
import { buildSchedulePlan } from '@/features/campaigns/utils/schedule-plan'

afterEach(() => cleanup())

function Field({ initial, disabled }: { initial: ScheduleWindowValue; disabled?: boolean }) {
  const [value, setValue] = useState(initial)
  const [open, setOpen] = useState(false)
  return (
    <>
      <ScheduleWindowField value={value} onChange={setValue} open={open} onOpenChange={setOpen} disabled={disabled} />
      <output data-testid="value">{JSON.stringify(value)}</output>
    </>
  )
}

const valueOf = () => JSON.parse(screen.getByTestId('value').textContent!) as ScheduleWindowValue

describe('campo "Início e janela diária"', () => {
  it('resume data e janela; o fim avança quando o início passa dele', () => {
    expect(scheduleWindowSummary({ data: '2026-10-06', de: '08:30', ate: '17:30' })).toBe('Ter, 06/10/2026 · 08:30 – 17:30')
    expect(scheduleWindowSummary({ data: '', de: '08:30', ate: '17:30' })).toBeNull()
    expect(withStart({ data: '', de: '08:30', ate: '10:00' }, '09:00')).toMatchObject({ de: '09:00', ate: '10:00' })
    expect(withStart({ data: '', de: '08:30', ate: '10:00' }, '11:00')).toMatchObject({ de: '11:00', ate: '11:30' })
  })

  it('expande o painel com calendário e horários; escolher atualiza o valor e Concluir fecha', () => {
    render(<Field initial={{ data: '', de: '08:30', ate: '17:30' }} />)
    const trigger = screen.getByRole('button', { name: /Escolha a data de início/ })
    expect(screen.queryByRole('listbox')).toBeNull()
    fireEvent.click(trigger)
    expect(trigger.getAttribute('aria-expanded')).toBe('true')
    const [inicio, fim] = screen.getAllByRole('listbox')
    // fim ≤ início fica indisponível
    expect(fim!.querySelector('[aria-selected]') && screen.getAllByRole('option', { name: '08:30' })[1]!.hasAttribute('disabled')).toBe(true)
    fireEvent.click(inicio!.querySelectorAll('[role="option"]')[2]!) // 09:00
    expect(valueOf()).toMatchObject({ de: '09:00', ate: '17:30' })
    fireEvent.click(screen.getByRole('button', { name: /Concluir/ }))
    expect(screen.queryByRole('listbox')).toBeNull()
  })

  it('somente leitura não abre', () => {
    render(<Field initial={{ data: '2026-10-06', de: '08:30', ate: '17:30' }} disabled />)
    const trigger = screen.getByRole('button', { name: /06\/10\/2026/ })
    expect(trigger.hasAttribute('disabled')).toBe(true)
  })
})

describe('plano de envio', () => {
  const inicio = new Date('2026-10-05T00:00:00-03:00') // segunda
  const plan = (total: number, limiteDiario: number | null = 1000) => buildSchedulePlan({ inicio, janela: { de: '08:30', ate: '17:30' }, porMinuto: 2, total, limiteDiario })
  const ready = { status: 'ready' as const }

  it('mostra a previsão de término, o que limita e um dia por linha, com o limite do número', () => {
    render(<SchedulePlanView plan={plan(2500)} hasDate limit={ready} total={2500} porMinuto={2} />)
    expect(screen.getByTestId('plan-finish').textContent).toMatch(/^qua, 07\/10 às /)
    expect(screen.getByTestId('plan-limit').textContent).toBe('Limitado pelo canal') // 540 min × 2/min = 1.080 > 1.000 do número
    expect(screen.getAllByTestId('plan-day')).toHaveLength(3)
    expect(screen.getAllByTestId('plan-day')[1]!.textContent).toContain('1.000 / 2.000')
    expect(screen.getByText('destinatários por 24 h')).toBeTruthy()
    expect(screen.queryByText(/· limite do número na Meta/)).toBeNull()
    expect(screen.queryByText(/tier inicial/)).toBeNull()
  })

  it('número sem limite mostra "Sem limite"', () => {
    render(<SchedulePlanView plan={plan(2500, null)} hasDate limit={ready} total={2500} porMinuto={2} />)
    expect(screen.getByTestId('plan-channel-limit').textContent).toBe('Sem limite')
    expect(screen.getByTestId('plan-limit').textContent).toBe('Limitado pela janela')
  })

  it('sem o limite da Meta não mostra plano nem número de reserva; "Tentar novamente" refaz', () => {
    const onRetry = vi.fn()
    render(<SchedulePlanView plan={null} hasDate limit={{ status: 'error', message: 'Sem limite da Meta.', onRetry }} total={2500} porMinuto={2} />)
    expect(screen.getByRole('alert').textContent).toContain('Sem limite da Meta.')
    expect(screen.queryByTestId('plan-finish')).toBeNull()
    expect(screen.queryByText('1.000')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Tentar novamente/ }))
    expect(onRetry).toHaveBeenCalled()
  })

  it('mais de 10 dias: "Mostrar mais" revela o resto', () => {
    render(<SchedulePlanView plan={plan(13000)} hasDate limit={ready} total={13000} porMinuto={2} />)
    expect(screen.getAllByTestId('plan-day')).toHaveLength(10)
    fireEvent.click(screen.getByRole('button', { name: /Mostrar mais 3 dias/ }))
    expect(screen.getAllByTestId('plan-day')).toHaveLength(13)
  })

  it('sem data oferece "Escolher data"; carregando o limite mostra skeleton; público vazio mostra estado vazio', () => {
    const onChooseDate = vi.fn()
    const { rerender } = render(<SchedulePlanView plan={null} hasDate={false} limit={ready} total={10} porMinuto={8} onChooseDate={onChooseDate} />)
    fireEvent.click(screen.getByRole('button', { name: 'Escolher data' }))
    expect(onChooseDate).toHaveBeenCalled()
    rerender(<SchedulePlanView plan={null} hasDate limit={{ status: 'loading' }} total={10} porMinuto={8} />)
    expect(screen.getByTestId('plan-loading')).toBeTruthy()
    rerender(<SchedulePlanView plan={plan(0)} hasDate limit={ready} total={0} porMinuto={8} />)
    expect(screen.getByText('Público vazio')).toBeTruthy()
  })
})
