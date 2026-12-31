/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import type { LeadEventDto } from '@/features/funnel/types'

const event = (over: Partial<LeadEventDto>): LeadEventDto => ({
  id: 'e', tipo: 'etapa', de: 'prospeccao', para: 'lead', caminho: 'automatico', userId: null, userNome: null, justificativa: null, em: '2026-10-13T12:00:00Z', ...over,
})

vi.mock('@/features/funnel/hooks/useFunnel', () => ({
  useLeadEvents: () => ({
    isLoading: false,
    data: [
      event({ id: 'e1', caminho: 'arrastar', de: 'venda_quente', para: 'lead', userId: 'u1', userNome: 'Ana', justificativa: 'Cliente pediu para esperar' }),
      event({ id: 'e2' }),
      event({ id: 'e3', de: 'lead', para: 'venda_quente', caminho: 'campanha', em: '2026-11-05T15:00:00Z' }),
      event({ id: 'e4', caminho: 'meta_lead_ads', em: '2026-11-06T15:00:00Z' }),
    ],
  }),
}))
vi.mock('@/features/companies/hooks/useCompanyDirectory', () => ({ useCompanyMembers: () => ({ data: [] }) }))

import { HistorySection } from '@/features/clients/components/profile/HistorySection'

afterEach(() => cleanup())

describe('histórico do lead', () => {
  it('mostra quem moveu, a justificativa e separa manual com justificativa de automático', () => {
    render(<HistorySection leadId="l1" />)
    expect(screen.getByText('Justificativa: “Cliente pediu para esperar”')).toBeTruthy()
    expect(screen.getByText('Manual com justificativa')).toBeTruthy()
    expect(screen.getAllByText('Automático')).toHaveLength(3)
    expect(screen.getByText(/por formulário da Meta/)).toBeTruthy()
    expect(screen.getByText(/Ana · arrastando o card/)).toBeTruthy()
  })
})
