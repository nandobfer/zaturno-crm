/** @vitest-environment happy-dom */

import React from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { framerMotionMock } from '../../helpers/framer-motion'
import type { AppointmentDto } from '@/features/agenda/types'

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock('@/features/companies/hooks/useCompanySlug', () => ({ useCompanySlug: () => 'acme' }))
vi.mock('@/features/agenda/hooks/useAgendaAccess', () => ({ useAgendaAccess: () => ({ canSeeTeam: false }) }))
vi.mock('@/features/companies/hooks/useCompanyDirectory', () => ({ useCompanyMembers: () => ({ data: [] }) }))
vi.mock('@/features/users/hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ data: { _id: 'u1' } }) }))
vi.mock('@/features/visits/components/AppointmentVisitAction', () => ({ AppointmentVisitAction: () => null }))
vi.mock('@/features/agenda/hooks/useAppointmentMutations', () => ({
  useCancelAppointment: () => ({ mutate: vi.fn() }),
  useReassignAppointment: () => ({ mutate: vi.fn() }),
}))

import { AppointmentDetailsDialog } from '@/features/agenda/components/AppointmentDetailsDialog'

const appointment: AppointmentDto = {
  id: 'a1', tipo: 'reuniao', tipoNome: 'Reunião', cor: 'azul', clientId: 'c1', clientNome: 'Fazenda Santa Luzia do Vale Verde', leadId: null, data: '2026-11-24', inicio: '14:00', fim: '15:00',
  inicioEm: '2026-11-24T17:00:00.000Z', fimEm: '2026-11-24T18:00:00.000Z', observacoes: '', responsavelId: 'u1', responsavelNome: 'Ana', status: 'agendado', motivoCancelamento: null, historico: [], visita: null,
}

afterEach(() => cleanup())

describe('Agenda: detalhes do compromisso', () => {
  it('Editar é um botão de ícone no topo: fecha os detalhes e abre a edição', () => {
    const onOpenChange = vi.fn()
    const onEdit = vi.fn()
    render(<AppointmentDetailsDialog item={appointment} onOpenChange={onOpenChange} onEdit={onEdit} />)
    const edit = screen.getByRole('button', { name: 'Editar compromisso' })
    expect(edit.textContent).toBe('')
    fireEvent.click(edit)
    expect(onOpenChange).toHaveBeenCalledWith(false)
    expect(onEdit).toHaveBeenCalledWith(appointment)
  })

  it('o rodapé não tem mais "Editar"; o X de fechar continua e o título reserva espaço para os botões', () => {
    render(<AppointmentDetailsDialog item={appointment} onOpenChange={() => {}} onEdit={() => {}} />)
    expect(screen.queryByRole('button', { name: /^Editar$/ })).toBeNull()
    expect(screen.getByRole('button', { name: 'Close' })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Abrir a ficha/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Cancelar compromisso/ })).toBeTruthy()
    const header = screen.getByRole('heading', { name: /Reunião · Fazenda/ }).parentElement!
    expect(header.classList.contains('pr-20')).toBe(true)
  })

  it('o lápis fica à esquerda do X, na mesma faixa do topo', () => {
    render(<AppointmentDetailsDialog item={appointment} onOpenChange={() => {}} onEdit={() => {}} />)
    const edit = screen.getByRole('button', { name: 'Editar compromisso' })
    const close = screen.getByRole('button', { name: 'Close' })
    expect(['absolute', 'right-10', 'top-2'].every((name) => edit.classList.contains(name))).toBe(true)
    expect(['absolute', 'right-4', 'top-4'].every((name) => close.classList.contains(name))).toBe(true)
    const content = screen.getByRole('dialog')
    expect(content.contains(edit) && content.contains(close)).toBe(true)
  })

  it('ao abrir, o foco não vai para o lápis e a dica não abre sozinha', async () => {
    render(<AppointmentDetailsDialog item={appointment} onOpenChange={() => {}} onEdit={() => {}} />)
    await new Promise((resolve) => setTimeout(resolve, 0))
    const edit = screen.getByRole('button', { name: 'Editar compromisso' })
    expect(document.activeElement).not.toBe(edit)
    expect(document.activeElement).toBe(screen.getByRole('dialog'))
    // Foco programático no contêiner sem o anel padrão do navegador em volta do diálogo inteiro.
    expect(screen.getByRole('dialog').classList.contains('focus:outline-none')).toBe(true)
    expect(edit.getAttribute('data-state')).not.toBe('delayed-open')
    expect(screen.queryByRole('tooltip')).toBeNull()
  })
})
