/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import type { AuditLogDto } from '@/features/audit/types'

vi.mock('framer-motion', async () => (await import('../../helpers/framer-motion')).framerMotionMock())
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

import { AuditLogCards } from '@/features/audit/components/AuditLogCards'

afterEach(cleanup)

const log = (over: Partial<AuditLogDto>): AuditLogDto => ({
  id: 'l1', acao: 'CRIAR', entidade: 'Usuario', entidadeId: '665f1c2e9b1d4a0012345678', userId: 'u1', usuarioNome: 'Ana', companyId: 'c1', empresaNome: 'Acme',
  timestamp: '2026-11-20T13:45:10.000Z', ...over,
})

describe('Auditoria em cards no celular (ZC-57)', () => {
  it('mostra quem, em qual empresa e quando, com o copiar ID sempre visível', () => {
    render(<AuditLogCards logs={[log({}), log({ id: 'l2', companyId: null, empresaNome: null, usuarioNome: null })]} onView={vi.fn()} />)
    const [acme, global] = screen.getAllByTestId('audit-card')
    expect(within(acme!).getByText('Ana')).toBeTruthy()
    expect(within(acme!).getByText('Acme')).toBeTruthy()
    expect(within(acme!).getByText(/20\/11\/2026/)).toBeTruthy()
    const copy = within(acme!).getByRole('button', { name: 'Copiar ID' })
    expect(copy.classList.contains('opacity-0')).toBe(false)
    expect(within(global!).getByText('Global')).toBeTruthy()
    expect(within(global!).getByText('Usuário removido')).toBeTruthy()
  })

  it('Visualizar abre o detalhe do registro', () => {
    const onView = vi.fn()
    const item = log({})
    render(<AuditLogCards logs={[item]} onView={onView} />)
    fireEvent.click(screen.getByRole('button', { name: 'Visualizar' }))
    expect(onView).toHaveBeenCalledWith(item)
  })
})
