/** @vitest-environment happy-dom */

import React from 'react'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { framerMotionMock } from '../../helpers/framer-motion'
import type { AppointmentDto } from '@/features/agenda/types'

vi.mock('framer-motion', () => framerMotionMock())

import { AgendaTimeGrid } from '@/features/agenda/components/AgendaTimeGrid'

const appointment = (over: Partial<AppointmentDto> = {}): AppointmentDto => ({
  id: 'a1', tipo: 'reuniao', tipoNome: 'Reunião', cor: 'azul', clientId: 'c1', clientNome: 'Fazenda', leadId: null, data: '2026-11-24', inicio: '14:00', fim: '15:00',
  inicioEm: '2026-11-24T17:00:00.000Z', fimEm: '2026-11-24T18:00:00.000Z', observacoes: '', responsavelId: 'u1', responsavelNome: 'Ana', status: 'agendado', motivoCancelamento: null, historico: [], visita: null,
  ...over,
})

const DAYS = ['2026-11-24', '2026-11-25']

function renderGrid(items: AppointmentDto[] = [appointment()]) {
  const props = { onOpen: vi.fn(), onCreateAt: vi.fn(), onReschedule: vi.fn() }
  const view = render(<AgendaTimeGrid days={DAYS} today="2026-11-24" items={items} showResponsible={false} {...props} />)
  const rerender = (next: AppointmentDto[]) => view.rerender(<AgendaTimeGrid days={DAYS} today="2026-11-24" items={next} showResponsible={false} {...props} />)
  return { ...props, rerender }
}

function mockHover(matches: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches, media: query, addEventListener: () => {}, removeEventListener: () => {} }))
}

const rect = (left: number, top: number, right: number, bottom: number) => ({ left, top, right, bottom, x: left, y: top, width: right - left, height: bottom - top, toJSON: () => ({}) }) as DOMRect

/** Retângulos simulados: área visível 100–500 px, corpo começando em 100 px, coluna de horas até 56 px. */
function mockRects() {
  const body = screen.getByTestId(`agenda-day-${DAYS[0]}`).parentElement!
  const scroll = body.parentElement!
  const gutter = body.querySelector('[aria-hidden="true"]')!
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    if (this === scroll) return rect(0, 100, 1000, 500)
    if (this === body) return rect(0, 100, 1000, 868)
    if (this === gutter) return rect(0, 100, 56, 868)
    return rect(0, 0, 0, 0)
  })
}

const pointerMove = (clientX: number, clientY: number) =>
  act(() => {
    window.dispatchEvent(new window.PointerEvent('pointermove', { clientX, clientY, pointerType: 'mouse' }))
  })

beforeEach(() => {
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    callback(0)
    return 1
  })
  vi.stubGlobal('cancelAnimationFrame', () => {})
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('Agenda: linha guia do mouse', () => {
  it('aparece na altura exata do ponteiro, com o horário encaixado, e some fora da grade', () => {
    mockHover(true)
    renderGrid([])
    mockRects()
    pointerMove(400, 196)
    const guide = screen.getByTestId('agenda-pointer-guide')
    expect(guide.style.top).toBe('96px')
    expect(guide.textContent).toBe('08:00')
    pointerMove(400, 203)
    expect(screen.getByTestId('agenda-pointer-guide').style.top).toBe('103px')
    pointerMove(400, 600)
    expect(screen.queryByTestId('agenda-pointer-guide')).toBeNull()
    pointerMove(30, 196)
    expect(screen.queryByTestId('agenda-pointer-guide')).toBeNull()
  })

  it('não captura o ponteiro (não bloqueia o drop nem o clique)', () => {
    mockHover(true)
    renderGrid([])
    mockRects()
    pointerMove(400, 196)
    expect(screen.getByTestId('agenda-pointer-guide').classList.contains('pointer-events-none')).toBe(true)
  })

  it('continua visível enquanto se arrasta um compromisso (escuta a janela, não a grade)', async () => {
    mockHover(true)
    renderGrid()
    mockRects()
    const card = screen.getByRole('button', { name: /Reunião com Fazenda/ })
    fireEvent.pointerDown(card, { button: 0, isPrimary: true, pointerId: 1, clientX: 400, clientY: 196 })
    // Fora da grade no DOM (como acontece com o ponteiro do arraste), mas sobre ela na tela.
    act(() => {
      document.body.dispatchEvent(new window.PointerEvent('pointermove', { bubbles: true, clientX: 400, clientY: 260, pointerType: 'mouse', isPrimary: true, pointerId: 1 }))
    })
    expect(card.classList.contains('cursor-grabbing')).toBe(true)
    expect(screen.getByTestId('agenda-pointer-guide').style.top).toBe('160px')
    act(() => {
      document.body.dispatchEvent(new window.PointerEvent('pointerup', { bubbles: true, clientX: 400, clientY: 260, pointerType: 'mouse', isPrimary: true, pointerId: 1 }))
    })
    // O dnd-kit segura por alguns ms um bloqueio de clique na janela depois do arraste: espera para não vazar ao próximo caso.
    await act(() => new Promise((resolve) => setTimeout(resolve, 100)))
  })

  it('não aparece em telas sem hover', () => {
    mockHover(false)
    renderGrid([])
    mockRects()
    pointerMove(400, 196)
    expect(screen.queryByTestId('agenda-pointer-guide')).toBeNull()
  })

  it('o clique em horário vazio continua agendando ali', () => {
    mockHover(true)
    const props = renderGrid([])
    mockRects()
    pointerMove(400, 196)
    const column = screen.getByTestId(`agenda-day-${DAYS[1]}`)
    fireEvent.click(column, { offsetY: 96 })
    expect(props.onCreateAt).toHaveBeenCalledTimes(1)
    expect(props.onCreateAt.mock.calls[0]![0]).toBe(DAYS[1])
  })
})

describe('Agenda: indicador de agora', () => {
  it('aparece só na coluna de hoje, na altura da hora de Brasília, e acompanha o relógio', () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
    vi.setSystemTime(new Date('2026-11-24T12:34:00.000Z'))
    renderGrid([])
    const now = screen.getByTestId('agenda-now')
    expect(screen.getByTestId(`agenda-day-${DAYS[0]}`).contains(now)).toBe(true)
    expect(now.getAttribute('data-time')).toBe('09:34')
    expect(parseFloat(now.style.top)).toBeCloseTo(((9 * 60 + 34 - 6 * 60) / 60) * 48)
    expect(screen.getAllByTestId('agenda-now')).toHaveLength(1)
    expect(now.classList.contains('pointer-events-none')).toBe(true)
    act(() => {
      vi.advanceTimersByTime(60_000)
    })
    expect(screen.getByTestId('agenda-now').getAttribute('data-time')).toBe('09:35')
  })

  it('não aparece fora de 6h–22h nem em semana sem hoje', () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
    vi.setSystemTime(new Date('2026-11-25T02:00:00.000Z')) // 23:00 do dia 24 em Brasília
    renderGrid([])
    expect(screen.queryByTestId('agenda-now')).toBeNull()
    cleanup()
    vi.setSystemTime(new Date('2026-11-30T15:00:00.000Z'))
    renderGrid([])
    expect(screen.queryByTestId('agenda-now')).toBeNull()
  })
})

describe('Agenda: ajustar o fim pela borda', () => {
  const drag = (handle: HTMLElement, fromY: number, toY: number) => {
    fireEvent.pointerDown(handle, { button: 0, pointerId: 1, clientY: fromY })
    fireEvent.pointerMove(handle, { pointerId: 1, clientY: toY })
  }

  it('a altura segue o ponteiro sem degraus e, ao soltar, grava só o novo fim', () => {
    const props = renderGrid()
    const handle = screen.getByTestId('appointment-resize-a1')
    drag(handle, 100, 158)
    expect(screen.getByTestId('appointment-a1').getAttribute('data-height')).toBe(String(48 + 58))
    fireEvent.pointerUp(handle, { pointerId: 1, clientY: 158 })
    expect(props.onReschedule).toHaveBeenCalledTimes(1)
    expect(props.onReschedule).toHaveBeenCalledWith(expect.objectContaining({ id: 'a1' }), { data: '2026-11-24', inicio: '14:00', fim: '16:15' })
    expect(props.onOpen).not.toHaveBeenCalled()
  })

  it('gesto interrompido também grava; sem passo inteiro não chama a API', () => {
    const props = renderGrid()
    const handle = screen.getByTestId('appointment-resize-a1')
    drag(handle, 100, 105)
    fireEvent.pointerUp(handle, { pointerId: 1, clientY: 105 })
    expect(props.onReschedule).not.toHaveBeenCalled()
    drag(handle, 100, 76)
    fireEvent.pointerCancel(handle, { pointerId: 1 })
    fireEvent.lostPointerCapture(handle, { pointerId: 1 })
    expect(props.onReschedule).toHaveBeenCalledTimes(1)
    expect(props.onReschedule.mock.calls[0]![1]).toEqual({ data: '2026-11-24', inicio: '14:00', fim: '14:30' })
  })

  it('depois de soltar mantém a nova altura; se a gravação falhar, volta à duração anterior', () => {
    const { rerender } = renderGrid()
    const handle = screen.getByTestId('appointment-resize-a1')
    drag(handle, 100, 158)
    fireEvent.pointerUp(handle, { pointerId: 1, clientY: 158 })
    const block = () => screen.getByTestId('appointment-a1').getAttribute('data-height')
    expect(block()).toBe('108')
    rerender([appointment({ fim: '16:15' })]) // resposta otimista
    expect(block()).toBe('108')
    rerender([appointment()]) // falhou: rollback
    expect(block()).toBe('48')
  })

  it('sem resposta, a altura soltada não fica presa', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    renderGrid()
    const handle = screen.getByTestId('appointment-resize-a1')
    drag(handle, 100, 158)
    fireEvent.pointerUp(handle, { pointerId: 1, clientY: 158 })
    expect(screen.getByTestId('appointment-a1').getAttribute('data-height')).toBe('108')
    act(() => {
      vi.advanceTimersByTime(1000)
    })
    expect(screen.getByTestId('appointment-a1').getAttribute('data-height')).toBe('48')
  })

  it('clique na alça não abre os detalhes; clique no corpo do card abre', () => {
    const props = renderGrid()
    fireEvent.click(screen.getByTestId('appointment-resize-a1'))
    expect(props.onOpen).not.toHaveBeenCalled()
    expect(props.onCreateAt).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: /Reunião com Fazenda/ }))
    expect(props.onOpen).toHaveBeenCalledWith(expect.objectContaining({ id: 'a1' }))
  })

  it('a alça fica fora do arraste do card (o card continua arrastável)', () => {
    renderGrid()
    const card = screen.getByRole('button', { name: /Reunião com Fazenda/ })
    const handle = screen.getByTestId('appointment-resize-a1')
    expect(card.getAttribute('aria-roledescription')).toBe('draggable')
    expect(handle.hasAttribute('aria-roledescription')).toBe(false)
    expect(card.contains(handle)).toBe(false)
  })
})
