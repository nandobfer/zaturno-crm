/** @vitest-environment happy-dom */

import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { framerMotionMock } from '../../helpers/framer-motion'
import type { AppointmentDto } from '@/features/agenda/types'

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('@/features/agenda/hooks/useAgendaAccess', () => ({ useAgendaAccess: () => ({ canSeeTeam: false }) }))
vi.mock('@/features/agenda/hooks/useAppointmentTypes', () => ({ useAppointmentTypes: () => ({ data: [] }) }))
vi.mock('@/features/agenda/hooks/useAppointmentMutations', () => ({
  useCreateAppointment: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useUpdateAppointment: () => ({ mutateAsync: vi.fn(), isPending: false }),
}))
vi.mock('@/features/clients/components/picker/ClientSearchPicker', () => ({
  ClientSearchPicker: () => <div data-testid="busca-cliente" />,
}))

import { AppointmentFormDialog } from '@/features/agenda/components/AppointmentFormDialog'

afterEach(() => cleanup())

/** Mesmo nome do print da issue #80. */
const LONG_NAME = 'FERNANDO BURGOS FERNANDES DESENVOLVIMENTO DE SOFTWARE LTDA'

const appointment = (): AppointmentDto => ({
  id: 'a1', tipo: 'reuniao', tipoNome: 'Reunião', cor: 'azul', clientId: 'c1', clientNome: LONG_NAME, leadId: null, data: '2026-10-23', inicio: '14:00', fim: '15:00',
  inicioEm: '2026-10-23T17:00:00.000Z', fimEm: '2026-10-23T18:00:00.000Z', observacoes: '', responsavelId: 'u1', responsavelNome: 'Ana', status: 'agendado', motivoCancelamento: null, historico: [], visita: null,
})

async function renderEditing() {
  render(<AppointmentFormDialog state={{ mode: 'edit', item: appointment() }} onOpenChange={vi.fn()} />)
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

describe('AppointmentFormDialog em edição (issue #80)', () => {
  it('a descrição com o nome longo quebra em vez de alargar o modal (wrap-anywhere)', async () => {
    await renderEditing()
    const description = screen.getByText(`Reunião com ${LONG_NAME}`)
    expect(description.classList.contains('wrap-anywhere')).toBe(true)
  })
})
