/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'
import type { ProposalDto } from '@/features/proposals/types'

vi.mock('framer-motion', () => framerMotionMock())

import { ProposalRow } from '@/features/proposals/components/ProposalRow'
import { proposalFlags, proposalRowActions, resultMessage } from '@/features/proposals/utils/proposal-actions'

const proposal = (over: Partial<ProposalDto> = {}): ProposalDto => ({
  id: 'p1', quoteId: 'q1', numero: '000123', versao: 1, templateNome: 'Padrão', categoria: { nome: 'Propostas', titulo: 'Proposta', artigo: 'a' }, status: 'emitida', substituida: false, cancelada: false, vencida: false, desatualizada: false, atual: true, cotacaoAberta: true,
  resposta: { situacao: 'sem_resposta', origem: null, motivo: null, em: null, por: null }, total: 55800, economia: 6200, validaAte: '2026-10-20T12:00:00Z', fileName: 'Proposta-000123-v1.pdf', envios: [],
  criadaEm: '2026-10-10T12:00:00Z', criadaPor: 'Ana', ...over,
})
const ALL = { create: true, send: true }
const handlers = { onOpenPdf: vi.fn(), onDownloadPdf: vi.fn(), onSend: vi.fn(), onRegenerate: vi.fn(), onApprove: vi.fn(), onReject: vi.fn(), onUndo: vi.fn() }
const reprovada = (motivo = 'Preço acima do esperado') => ({ situacao: 'reprovada' as const, origem: 'manual' as const, motivo, em: '2026-10-12T12:00:00Z', por: 'Ana' })

afterEach(() => cleanup())

describe('ações e selos da proposta', () => {
  it('vigente: envia, aprova e reprova; não oferece nova versão nem desfazer', () => {
    expect(proposalRowActions(proposal(), ALL)).toEqual({ send: true, resend: false, regenerate: false, approve: true, reject: true, undo: false })
  })

  it('substituída e cancelada: só abrir e baixar (CA-024)', () => {
    const none = { send: false, resend: false, regenerate: false, approve: false, reject: false, undo: false }
    expect(proposalRowActions(proposal({ substituida: true, atual: false }), ALL)).toEqual(none)
    expect(proposalRowActions(proposal({ cancelada: true, cotacaoAberta: false }), ALL)).toEqual(none)
  })

  it('vencida: sem envio, com nova versão e ainda recebe resultado (CA-026, CA-077)', () => {
    expect(proposalRowActions(proposal({ vencida: true }), ALL)).toMatchObject({ send: false, regenerate: true, approve: true, reject: true })
    expect(proposalFlags(proposal({ vencida: true }))).toEqual(['vencida'])
    // Com resultado registrado, "Vencida" sai dos selos.
    expect(proposalFlags(proposal({ vencida: true, resposta: { ...reprovada(), situacao: 'aprovada', motivo: null } }))).toEqual(['aprovada'])
  })

  it('reprovada: sem envio, com nova versão; dá para trocar para aprovada ou desfazer (CA-049, RN-041)', () => {
    const p = proposal({ resposta: reprovada() })
    expect(proposalRowActions(p, ALL)).toMatchObject({ send: false, regenerate: true, approve: true, reject: false, undo: true })
    expect(proposalFlags(p)).toEqual(['reprovada'])
  })

  it('desatualizada: envia (com confirmação) e oferece nova versão; envio com falha oferece reenviar', () => {
    const falhou = proposal({ desatualizada: true, envios: [{ id: 'e1', contatoNome: 'Marcos', telefone: '5544', tipo: 'documento', status: 'falha', conversationId: 'c1', em: '2026-10-11T12:00:00Z', userNome: 'Ana' }] })
    expect(proposalRowActions(falhou, ALL)).toMatchObject({ send: true, resend: true, regenerate: true })
  })

  it('sem permissão de gerar, nada de resultado nem nova versão; lead perdido só abre o PDF (RN-052)', () => {
    expect(proposalRowActions(proposal(), { create: false, send: true })).toMatchObject({ approve: false, reject: false, undo: false, regenerate: false })
    expect(proposalRowActions(proposal({ vencida: true }), ALL, true)).toMatchObject({ send: false, regenerate: false })
  })

  it('categoria no masculino: selos e mensagens concordam (RN-039)', () => {
    const orcamento = proposal({ categoria: { nome: 'Orçamentos', titulo: 'Orçamento', artigo: 'o' }, status: 'enviada', resposta: reprovada() })
    render(<ul><ProposalRow proposal={orcamento} actions={proposalRowActions(orcamento, ALL)} handlers={handlers} /></ul>)
    expect(screen.getByText('Enviado')).toBeTruthy()
    expect(screen.getByText('Reprovado')).toBeTruthy()
    expect(screen.getByTestId('proposal-result').textContent).toContain('Reprovado por Ana')
    expect(resultMessage(orcamento)).toBe('Orçamento nº 000123: marcado como reprovado.')
  })

  it('linha mostra título, número, versão, selos, último envio e o aviso de falha com "Reenviar"', () => {
    const p = proposal({
      status: 'lida',
      desatualizada: true,
      envios: [{ id: 'e1', contatoNome: 'Marcos', telefone: '5544', tipo: 'documento', status: 'falha', conversationId: 'c1', em: '2026-10-11T12:00:00Z', userNome: 'Ana' }],
    })
    render(<ul><ProposalRow proposal={p} actions={proposalRowActions(p, ALL)} handlers={handlers} /></ul>)
    expect(screen.getByText('nº 000123 · v1')).toBeTruthy()
    expect(screen.getByText('Lida')).toBeTruthy()
    expect(screen.getByText('Desatualizada')).toBeTruthy()
    expect(screen.getByText(/Último envio: Marcos/)).toBeTruthy()
    expect(screen.getByRole('alert').textContent).toContain('Não foi possível enviar a proposta nº 000123 para Marcos')
    expect(screen.getByRole('button', { name: /Reenviar/ })).toBeTruthy()
  })
})
