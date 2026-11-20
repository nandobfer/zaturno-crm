/** @vitest-environment happy-dom */

import { useCallback, useState } from 'react'
import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ProposalRecipientDto } from '@/features/proposals/types'

const mocks = vi.hoisted(() => ({ recipients: [] as unknown[] }))
vi.mock('@/features/proposals/hooks/useProposals', () => ({ useProposalRecipients: () => ({ data: mocks.recipients, isLoading: false }) }))
vi.mock('@/features/conversations/hooks/useSendTemplate', () => ({ useSendableTemplates: () => ({ data: { templates: [] } }) }))

import { useProposalSendOptions } from '@/features/proposals/hooks/useProposalSendOptions'
import { EMPTY_SEND_DRAFT, type ProposalSendDraft } from '@/features/proposals/utils/send-draft'

const recipient = (contactId: string, nome: string, extra: Partial<ProposalRecipientDto> = {}): ProposalRecipientDto => ({
  contactId, nome, celular: '44999990000', principal: false, bloqueio: null, janelaExpiraEm: '2099-01-01T00:00:00Z', ...extra,
})

function useHarness(preferredContactId?: string | null) {
  const [draft, setDraft] = useState<ProposalSendDraft>(EMPTY_SEND_DRAFT)
  const onDraft = useCallback((next: ProposalSendDraft) => setDraft(next), [])
  const captionFor = useCallback((name: string) => `Olá, ${name}!`, [])
  const send = useProposalSendOptions('l1', true, draft, onDraft, captionFor, preferredContactId)
  return { draft, send }
}

beforeEach(() => {
  mocks.recipients = [recipient('principal', 'Ana', { principal: true }), recipient('conversa', 'Bruno'), recipient('bloqueado', 'Carla', { bloqueio: 'Em opt-out' })]
})

describe('destinatário do envio da proposta (issue #218)', () => {
  it('com o contato da conversa, ele já vem escolhido com a mensagem padrão', () => {
    const { result } = renderHook(() => useHarness('conversa'))
    expect(result.current.draft.contactId).toBe('conversa')
    expect(result.current.draft.legenda).toBe('Olá, Bruno!')
  })

  it('contato da conversa que não pode receber cai no primeiro que pode (o principal antes)', () => {
    const { result } = renderHook(() => useHarness('bloqueado'))
    expect(result.current.draft.contactId).toBe('principal')
  })

  it('sem contato preferido ou com contato fora da lista, mantém a regra da ficha', () => {
    expect(renderHook(() => useHarness()).result.current.draft.contactId).toBe('principal')
    expect(renderHook(() => useHarness('outro-cliente')).result.current.draft.contactId).toBe('principal')
  })

  it('o vendedor pode trocar o contato; a escolha não é sobrescrita', () => {
    const { result, rerender } = renderHook(() => useHarness('conversa'))
    act(() => result.current.send.selectContact('principal'))
    rerender()
    expect(result.current.draft.contactId).toBe('principal')
    expect(result.current.draft.legenda).toBe('Olá, Ana!')
  })
})
