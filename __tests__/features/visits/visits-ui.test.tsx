/** @vitest-environment happy-dom */

import React from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { framerMotionMock } from '../../helpers/framer-motion'
import { defaultSettings } from '../../helpers/visit-settings'

const mocks = vi.hoisted(() => ({
  geo: { status: 'denied' } as Record<string, unknown>,
  active: null as Record<string, unknown> | null,
  checkIn: vi.fn(),
  checkOut: vi.fn(),
  summary: undefined as Record<string, unknown> | undefined,
  toastError: vi.fn(),
}))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: mocks.toastError, info: vi.fn() } }))
vi.mock('@/features/visits/hooks/useGeolocation', () => ({ useGeolocation: () => ({ state: mocks.geo, retry: vi.fn() }) }))
vi.mock('@/features/visits/hooks/useVisits', () => ({
  useVisitConfig: () => ({ data: { ...defaultSettings(), formulario: [{ id: 'cultura', nome: 'Cultura', tipo: 'escolha', obrigatorio: true, opcoes: ['Soja', 'Milho'] }] }, isLoading: false }),
  useVisitProposals: () => ({ data: [] }),
  useClientVisitSummary: (_id: string, enabled = true) => ({ data: enabled ? mocks.summary : undefined }),
}))
vi.mock('@/features/visits/hooks/useVisitActions', () => ({
  useActiveVisit: () => ({ visit: mocks.active, pendingCheckouts: [] }),
  useCheckIn: () => ({ mutateAsync: mocks.checkIn, isPending: false }),
  useCheckOut: () => ({ mutateAsync: mocks.checkOut, isPending: false }),
}))

import { CheckInDialog } from '@/features/visits/components/CheckInDialog'
import { CheckOutForm } from '@/features/visits/components/CheckOutForm'
import { PendingSyncBadge, VisitCycleBadge } from '@/features/visits/components/VisitBadges'

const SEDE = { latitude: -23.55052, longitude: -46.633308 }
const client = { id: 'c1', nome: 'Fazenda Boa Vista' }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.geo = { status: 'denied' }
  mocks.active = null
  mocks.summary = undefined
  mocks.checkIn.mockResolvedValue({ id: 'v1' })
})
afterEach(cleanup)

describe('Check-in (issue #51)', () => {
  it('localização negada: pede a foto do local e não envia sem ela', () => {
    render(<CheckInDialog target={{ client }} onOpenChange={() => {}} />)
    expect(screen.getByTestId('checkin-location-denied').textContent).toContain('Anexe uma foto do local')
    fireEvent.click(screen.getByRole('button', { name: 'Fazer check-in' }))
    expect(screen.getByText('Permita a localização ou anexe uma foto do local')).toBeTruthy()
    expect(mocks.checkIn).not.toHaveBeenCalled()
  })

  it('fora do raio (verificado no aparelho): aviso com a distância e a justificativa obrigatória', async () => {
    mocks.geo = { status: 'located', coords: { latitude: SEDE.latitude - 0.01, longitude: SEDE.longitude, precisao: 12 } }
    render(<CheckInDialog target={{ client: { ...client, localizacao: SEDE } }} onOpenChange={() => {}} />)
    expect(screen.getByText('Você está a 1,1 km do cliente. Informe o motivo.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Fazer check-in' }))
    expect(screen.getByText('Informe o motivo')).toBeTruthy()
    expect(mocks.checkIn).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText('Justificativa'), { target: { value: 'Atendimento na lavoura' } })
    fireEvent.click(screen.getByRole('button', { name: 'Fazer check-in' }))
    await vi.waitFor(() => expect(mocks.checkIn).toHaveBeenCalledWith(expect.objectContaining({ justificativa: 'Atendimento na lavoura', localizacao: expect.objectContaining({ precisao: 12 }) })))
  })

  it('compromisso da Agenda (sem a localização no alvo): usa a do cliente em cache e pede a justificativa fora do raio', () => {
    mocks.geo = { status: 'located', coords: { latitude: SEDE.latitude - 0.01, longitude: SEDE.longitude, precisao: 12 } }
    mocks.summary = { visitasAtivo: true, localizacao: { ...SEDE, origem: 'manual', atualizadoEm: new Date().toISOString() }, ciclo: null }
    render(<CheckInDialog target={{ client, appointmentId: 'a1' }} onOpenChange={() => {}} />)
    expect(screen.getByText('Você está a 1,1 km do cliente. Informe o motivo.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Fazer check-in' }))
    expect(mocks.checkIn).not.toHaveBeenCalled()
  })

  it('com outra visita em andamento, pede o check-out antes', () => {
    mocks.active = { id: 'v0', clientId: 'c9', clientNome: 'Sítio Verde', checkinEm: new Date().toISOString(), pendente: false }
    render(<CheckInDialog target={{ client }} onOpenChange={() => {}} />)
    expect(screen.getByRole('alert').textContent).toContain('Você tem uma visita em andamento em Sítio Verde. Faça o check-out antes.')
    expect(screen.queryByRole('button', { name: 'Fazer check-in' })).toBeNull()
  })
})

describe('Check-out (issue #51)', () => {
  const target = { id: 'v1', clientId: 'c1', clientNome: 'Fazenda Boa Vista' }

  it('exige o resultado, o motivo em "Sem venda" e os campos obrigatórios do formulário', async () => {
    render(<CheckOutForm target={target} onCancel={() => {}} onDone={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: 'Fazer check-out' }))
    expect(screen.getByText('Escolha o resultado')).toBeTruthy()
    fireEvent.click(screen.getByRole('radio', { name: 'Sem venda' }))
    expect(screen.getByLabelText('Motivo')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Fazer check-out' }))
    expect(document.getElementById('checkout-motivo-erro')?.textContent).toBe('Escolha o motivo')
    expect(screen.getAllByText('Escolha uma opção').length).toBeGreaterThan(0)
    expect(mocks.checkOut).not.toHaveBeenCalled()
  })

  it('Venda com o formulário preenchido envia o check-out', async () => {
    mocks.checkOut.mockResolvedValue({ visit: { id: 'v1' }, proximoPasso: null })
    const done = vi.fn()
    render(<CheckOutForm target={target} onCancel={() => {}} onDone={done} />)
    fireEvent.click(screen.getByRole('radio', { name: 'Venda' }))
    fireEvent.click(screen.getByRole('radio', { name: 'Soja' }))
    fireEvent.click(screen.getByRole('button', { name: 'Fazer check-out' }))
    await vi.waitFor(() => expect(mocks.checkOut).toHaveBeenCalledWith(expect.objectContaining({ resultado: 'venda', respostas: { cultura: 'Soja' } })))
    expect(done).toHaveBeenCalled()
  })
})

describe('selos (issue #51)', () => {
  it('"Aguardando envio" e o ciclo de visita', () => {
    render(<PendingSyncBadge show />)
    expect(screen.getByTestId('pending-sync').textContent).toContain('Aguardando envio')
    cleanup()
    render(<VisitCycleBadge ciclo={{ vencida: true, nunca: false, vencidaHaDias: 3 }} />)
    expect(screen.getByTestId('visit-cycle-badge').textContent).toBe('Visita vencida há 3 dias')
    cleanup()
    render(<VisitCycleBadge ciclo={{ vencida: true, nunca: true, vencidaHaDias: null }} />)
    expect(screen.getByTestId('visit-cycle-badge').textContent).toBe('Nunca visitado')
  })
})
