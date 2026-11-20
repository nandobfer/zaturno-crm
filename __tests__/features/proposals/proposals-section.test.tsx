/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'
import type { LeadCardDto } from '@/features/funnel/types'
import type { ProposalDto } from '@/features/proposals/types'

const mocks = vi.hoisted(() => ({
  proposals: { data: [] as unknown[], isLoading: false, isError: false, refetch: vi.fn() },
  quotes: { data: [] as unknown[] },
  result: vi.fn(),
  can: vi.fn((_key: string) => true),
  wizard: vi.fn((_props: Record<string, unknown>) => null),
  send: vi.fn((_props: Record<string, unknown>) => null),
}))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ can: mocks.can }) }))
vi.mock('@/features/funnel/hooks/useQuotes', () => ({ useQuotes: () => mocks.quotes }))
vi.mock('@/features/proposals/hooks/useProposals', () => ({
  useLeadProposals: () => mocks.proposals,
  useOpenProposalPdf: () => ({ open: vi.fn(), download: vi.fn() }),
  useProposalResult: () => ({ mutate: mocks.result }),
}))
// Diálogos pesados (assistente, envio, conversão) têm testes próprios.
vi.mock('@/features/proposals/components/wizard/ProposalWizard', () => ({ ProposalWizard: (props: Record<string, unknown>) => mocks.wizard(props) }))
vi.mock('@/features/proposals/components/send/SendProposalDialog', () => ({ SendProposalDialog: (props: Record<string, unknown>) => mocks.send(props) }))
vi.mock('@/components/ui/dropdown-menu', () => ({
  DropdownMenu: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DropdownMenuTrigger: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  DropdownMenuContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DropdownMenuSeparator: () => <hr />,
  DropdownMenuItem: ({ children, onSelect }: { children: React.ReactNode; onSelect?: () => void }) => <button type="button" onClick={onSelect}>{children}</button>,
}))

import { ProposalsSection } from '@/features/proposals/components/ProposalsSection'

const lead = { id: 'l1', clientId: 'c1', razaoSocial: 'Auto Center', etapa: 'venda_quente', temCotacaoAberta: true } as LeadCardDto
const proposal: ProposalDto = {
  id: 'p1', quoteId: 'q1', numero: '000123', versao: 1, templateNome: 'Padrão', categoria: { nome: 'Propostas', titulo: 'Proposta', artigo: 'a' }, status: 'enviada', substituida: false, cancelada: false, vencida: false, desatualizada: false, atual: true, cotacaoAberta: true,
  resposta: { situacao: 'sem_resposta', origem: null, motivo: null, em: null, por: null }, total: 340, economia: 0, validaAte: '2026-10-20T12:00:00Z', fileName: 'Proposta-000123-v1.pdf', envios: [], criadaEm: '2026-10-10T12:00:00Z', criadaPor: 'Ana',
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.can.mockReturnValue(true)
  mocks.quotes = { data: [{ id: 'q1', status: 'aberta', itens: [{ id: 'i1' }] }] }
})
afterEach(() => cleanup())

const renderSection = () => render(<ProposalsSection lead={lead} wizardQuoteId={undefined} onOpenWizard={vi.fn()} onCloseWizard={vi.fn()} onChanged={vi.fn()} />)

describe('seção Propostas da ficha', () => {
  it('sem propostas: orienta a gerar a partir da cotação aberta (MSG-029)', () => {
    mocks.proposals = { ...mocks.proposals, data: [] }
    renderSection()
    expect(screen.getByText('Nenhuma proposta.')).toBeTruthy()
    expect(screen.getAllByRole('button', { name: /Nova proposta/ }).length).toBeGreaterThan(0)
  })

  it('erro ao carregar oferece tentar de novo', () => {
    mocks.proposals = { ...mocks.proposals, data: undefined as unknown as unknown[], isError: true }
    renderSection()
    fireEvent.click(screen.getByRole('button', { name: /Tentar novamente/ }))
    expect(mocks.proposals.refetch).toHaveBeenCalled()
  })

  it('lista a versão com a situação de entrega', () => {
    mocks.proposals = { ...mocks.proposals, isError: false, data: [proposal] }
    renderSection()
    expect(screen.getByText('nº 000123 · v1')).toBeTruthy()
    expect(screen.getByText('Enviada')).toBeTruthy()
  })

  it('"Marcar como aprovada" só registra o resultado, sem mover o lead (RN-022)', () => {
    mocks.proposals = { ...mocks.proposals, isError: false, data: [proposal] }
    renderSection()
    fireEvent.click(screen.getByRole('button', { name: /Marcar como aprovada/ }))
    expect(mocks.result).toHaveBeenCalledWith({ proposalId: 'p1', input: { resultado: 'aprovada' } })
  })

  it('mostra 1 versão recolhida e "Ver mais" com as demais (D5)', () => {
    const versions = [3, 2, 1].map((versao) => ({ ...proposal, id: `p${versao}`, versao, substituida: versao < 3, atual: versao === 3 }))
    mocks.proposals = { ...mocks.proposals, isError: false, data: versions }
    renderSection()
    expect(screen.getAllByText(/nº 000123 · v/)).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: /Ver mais \(\+2\)/ }))
    expect(screen.getAllByText(/nº 000123 · v/)).toHaveLength(3)
  })

  it('lead perdido: sem "Nova proposta" nem ações de envio (RN-052)', () => {
    mocks.proposals = { ...mocks.proposals, isError: false, data: [proposal] }
    render(<ProposalsSection lead={{ ...lead, etapa: 'perdido' }} wizardQuoteId={undefined} onOpenWizard={vi.fn()} onCloseWizard={vi.fn()} onChanged={vi.fn()} />)
    expect(screen.queryByRole('button', { name: /Nova proposta/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /^Enviar$/ })).toBeNull()
  })

  it('sem permissão de ver propostas, a seção não aparece', () => {
    mocks.can.mockImplementation((key: string) => key !== 'proposals.view')
    const { container } = renderSection()
    expect(container.innerHTML).toBe('')
  })

  it('painel do Atendimento: o contato da conversa chega ao assistente e ao envio (issue #218)', () => {
    mocks.proposals = { ...mocks.proposals, isError: false, data: [proposal] }
    render(<ProposalsSection lead={lead} wizardQuoteId={undefined} onOpenWizard={vi.fn()} onCloseWizard={vi.fn()} onChanged={vi.fn()} preferredContactId="contato1" />)
    expect(mocks.wizard.mock.lastCall?.[0].preferredContactId).toBe('contato1')
    expect(mocks.send.mock.lastCall?.[0].preferredContactId).toBe('contato1')
  })
})
