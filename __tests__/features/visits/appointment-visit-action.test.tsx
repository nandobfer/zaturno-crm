/** @vitest-environment happy-dom */

import React from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { framerMotionMock } from '../../helpers/framer-motion'
import { defaultSettings } from '../../helpers/visit-settings'

const mocks = vi.hoisted(() => ({
  settings: {} as Record<string, unknown>,
  outbox: [] as Array<Record<string, unknown>>,
}))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ can: () => true }) }))
vi.mock('@/features/visits/offline/useVisitOutbox', () => ({ useVisitOutbox: () => mocks.outbox }))
vi.mock('@/features/visits/hooks/useVisits', () => ({
  useVisitConfig: () => ({ data: { ...defaultSettings(), ...mocks.settings } }),
  useVisit: () => ({ data: undefined }),
}))
vi.mock('@/features/visits/components/CheckInButton', () => ({ CheckInButton: () => <button type="button">Check-in</button> }))
vi.mock('@/features/visits/components/VisitDetailsDialog', () => ({ VisitDetailsDialog: () => null }))

import { AppointmentVisitAction } from '@/features/visits/components/AppointmentVisitAction'

const item = (visita: { id: string; status: string } | null) => ({ id: 'a1', clientId: 'c1', clientNome: 'Fazenda Boa Vista', visita }) as never

beforeEach(() => {
  mocks.settings = {}
  mocks.outbox = []
})
afterEach(cleanup)

describe('ação do compromisso de visita (issue #51)', () => {
  it('regressão: visita realizada mostra o selo e "Ver visita", sem "Check-in"', () => {
    render(<AppointmentVisitAction item={item({ id: 'v1', status: 'realizada' })} />)
    expect(screen.queryByText('Check-in')).toBeNull()
    expect(screen.getByText('Realizada')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Ver visita' })).toBeTruthy()
  })

  it('planejada (ou sem visita) e em andamento usam o botão de check-in/check-out', () => {
    render(<AppointmentVisitAction item={item({ id: 'v1', status: 'planejada' })} />)
    expect(screen.getByText('Check-in')).toBeTruthy()
    cleanup()
    render(<AppointmentVisitAction item={item(null)} />)
    expect(screen.getByText('Check-in')).toBeTruthy()
    cleanup()
    render(<AppointmentVisitAction item={item({ id: 'v1', status: 'em_andamento' })} />)
    expect(screen.getByTestId('appointment-visit-checkin')).toBeTruthy()
  })

  it('"Não realizada": só o selo (reagendar) com a opção desligada; check-in atrasado com ela ligada', () => {
    render(<AppointmentVisitAction item={item({ id: 'v1', status: 'nao_realizada' })} />)
    expect(screen.getByText('Não realizada')).toBeTruthy()
    expect(screen.queryByText('Check-in')).toBeNull()
    cleanup()
    mocks.settings = { checkinAtrasado: true }
    render(<AppointmentVisitAction item={item({ id: 'v1', status: 'nao_realizada' })} />)
    expect(screen.getByText('Não realizada')).toBeTruthy()
    expect(screen.getByText('Check-in')).toBeTruthy()
  })

  it('check-out guardado no aparelho mostra "Aguardando envio" no lugar do botão', () => {
    mocks.outbox = [{ key: 'checkout:v1', kind: 'checkout', visitId: 'v1', body: {} }]
    render(<AppointmentVisitAction item={item({ id: 'v1', status: 'em_andamento' })} />)
    expect(screen.getByTestId('pending-sync').textContent).toContain('Aguardando envio')
    expect(screen.queryByText('Check-in')).toBeNull()
  })
})
