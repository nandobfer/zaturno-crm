/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'
import type { LeadCardDto } from '@/features/funnel/types'

/** Mesmo nome do print da issue #80. */
const LONG_NAME = 'FERNANDO BURGOS FERNANDES DESENVOLVIMENTO DE SOFTWARE LTDA'

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('@/features/funnel/hooks/useFunnelBoard', () => ({ useFunnelBoard: () => ({ labelOf: (_board: unknown, key: string) => key }) }))
vi.mock('@/features/clients/components/profile/HistorySection', () => ({ HistorySection: () => null }))
vi.mock('@/features/marketing/components/journey/JourneySection', () => ({ JourneySection: ({ leadId, contacts }: { leadId: string; contacts: Array<{ id: string }> }) => <p>{`jornada ${leadId} ${contacts.map((item) => item.id).join()}`}</p> }))
vi.mock('@/features/conversations/components/LinkContactDialog', () => ({ LinkContactDialog: () => null }))

import { UnlinkedLeadDialog } from '@/features/funnel/components/UnlinkedLeadDialog'

const card = (razaoSocial: string): LeadCardDto => ({
  id: 'l1',
  clientId: null,
  contactId: 'ct1',
  razaoSocial,
  tags: [],
  celular: '41999999999',
  semCliente: true,
  etapa: 'lead',
  ordem: 0,
  interesse: 0,
  valorCotacao: null,
  temCotacaoAberta: false,
  respondeu: false,
  responsavelId: null,
  responsavelNome: null,
  conversationId: null,
  filialId: null,
  campanhaOrigemId: null,
  campanhaEncerrada: false,
  motivoPerda: null,
  ultimaMovimentacaoEm: '2026-10-05T12:00:00Z',
})

afterEach(() => cleanup())

describe('Lead sem cliente com razão social longa (#80)', () => {
  it('o título quebra o nome longo em vez de alargar o modal e o ícone não encolhe', () => {
    render(<UnlinkedLeadDialog card={card(LONG_NAME)} onClose={vi.fn()} canLink onOpenChat={vi.fn()} onLinked={vi.fn()} />)

    const nome = screen.getByText(LONG_NAME)
    expect(nome.classList.contains('wrap-anywhere')).toBe(true)
    expect(nome.classList.contains('min-w-0')).toBe(true)

    // ZC-93: a jornada e a autorização valem também antes de existir cliente.
    expect(screen.getByText('jornada l1 ct1')).toBeTruthy()

    const titulo = nome.closest('.flex')
    expect(titulo).not.toBeNull()
    expect(titulo!.classList.contains('min-w-0')).toBe(true)

    const icone = titulo!.querySelector('svg')
    expect(icone).not.toBeNull()
    expect(icone!.classList.contains('shrink-0')).toBe(true)
  })
})
