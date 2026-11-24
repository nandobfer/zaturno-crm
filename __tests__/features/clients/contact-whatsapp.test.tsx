/** @vitest-environment happy-dom */

import React from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Types } from 'mongoose'
import type { ContactDto } from '@/features/clients/types'

const mocks = vi.hoisted(() => ({ can: vi.fn(), find: vi.fn() }))
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ can: mocks.can }) }))
vi.mock('@/features/companies/hooks/useCompanySlug', () => ({ useCompanySlug: () => 'orbita' }))
vi.mock('@/features/conversations/components/new-conversation/NewConversationDialog', () => ({
  NewConversationDialog: ({ open, initialClient, initialContact }: { open: boolean; initialClient: { id: string; nome: string }; initialContact: { nome: string } }) =>
    open ? <p>Nova conversa: {initialClient.id} · {initialClient.nome} · {initialContact.nome}</p> : null,
}))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/features/users/services/user-display-names', () => ({ userDisplayNames: vi.fn() }))
vi.mock('@/lib/db/models/Conversation', () => ({
  Conversation: { find: (...args: unknown[]) => ({ sort: (order: unknown) => ({ select: () => ({ lean: () => Promise.resolve(mocks.find(...args, order)) }) }) }) },
}))

import { ContactWhatsAppAction } from '@/features/clients/components/profile/ContactWhatsAppAction'
import { contactConversationIds } from '@/features/conversations/services/conversation-preview'

const contact = (over: Partial<ContactDto> = {}): ContactDto => ({
  id: 'k1', clientId: 'c1', nome: 'Maria Souza', cargo: '', celular: '5545999887766', whatsappValido: true, telefone: null, principal: true, origem: 'cadastro', filialId: null, fonte: null, conversaId: null, ...over,
})

beforeEach(() => {
  vi.clearAllMocks()
  mocks.can.mockReturnValue(true)
})

describe('atalho do WhatsApp no contato', () => {
  it('com conversa: abre a conversa no Atendimento', () => {
    render(<ContactWhatsAppAction contact={contact({ conversaId: 'v1' })} clientId="c1" clientName="Transportes X" clientOptOut={false} />)
    expect(screen.getByRole('link', { name: 'Abrir a conversa com Maria Souza' }).getAttribute('href')).toBe('/orbita/atendimento?conversa=v1')
  })

  it('sem conversa: abre a Nova conversa com o cliente e o contato já escolhidos', () => {
    render(<ContactWhatsAppAction contact={contact()} clientId="c1" clientName="Transportes X" clientOptOut={false} />)
    expect(screen.queryByText(/Nova conversa:/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Iniciar conversa com Maria Souza' }))
    expect(screen.getByText('Nova conversa: c1 · Transportes X · Maria Souza')).toBeTruthy()
  })

  it('bloqueado com o motivo na dica: opt-out do cliente ou sem permissão de enviar template', () => {
    const { rerender } = render(<ContactWhatsAppAction contact={contact()} clientId="c1" clientName="Transportes X" clientOptOut />)
    const button = screen.getByRole('button', { name: 'Iniciar conversa com Maria Souza' })
    expect(button.hasAttribute('disabled')).toBe(true)
    expect(button.parentElement!.getAttribute('title')).toBe('Cliente em opt-out: não recebe mensagens')

    mocks.can.mockImplementation((key: string) => key !== 'conversations.send_template')
    rerender(<ContactWhatsAppAction contact={contact()} clientId="c1" clientName="Transportes X" clientOptOut={false} />)
    expect(screen.getByRole('button', { name: 'Iniciar conversa com Maria Souza' }).parentElement!.getAttribute('title')).toBe('Sem permissão para iniciar conversa por template')
  })

  it('some sem WhatsApp válido (só fixo) e para quem não vê o Atendimento', () => {
    const { container, rerender } = render(<ContactWhatsAppAction contact={contact({ celular: null, whatsappValido: false, telefone: '554533334444' })} clientId="c1" clientName="X" clientOptOut={false} />)
    expect(container.textContent).toBe('')
    mocks.can.mockImplementation((key: string) => key !== 'conversations.view')
    rerender(<ContactWhatsAppAction contact={contact({ conversaId: 'v1' })} clientId="c1" clientName="X" clientOptOut={false} />)
    expect(container.innerHTML).toBe('')
  })
})

describe('conversa de cada contato na ficha', () => {
  const ids = [new Types.ObjectId(), new Types.ObjectId()]
  const ctx = (canView: boolean) => ({
    can: (key: string) => canView || key !== 'conversations.view',
    scopedFilter: vi.fn(async () => ({ companyId: 'co1', responsavelId: { $in: ['u1', null] } })),
  })

  it('só as conversas dentro do escopo de quem vê (carteira/filial), uma por contato', async () => {
    mocks.find.mockReturnValue([{ _id: 'v1', contactId: ids[0] }])
    const scoped = ctx(true)
    const map = await contactConversationIds(scoped as never, ids)
    expect(scoped.scopedFilter).toHaveBeenCalledWith('conversations.view', expect.anything())
    expect(mocks.find).toHaveBeenCalledWith({ companyId: 'co1', responsavelId: { $in: ['u1', null] }, contactId: { $in: ids } }, { ultimaMensagemEm: 1 })
    expect(map.get(String(ids[0]))).toBe('v1')
    expect(map.has(String(ids[1]))).toBe(false)
  })

  it('ZC-37: contato com conversas em dois números fica com a mais recente (a última da ordem crescente)', async () => {
    mocks.find.mockReturnValue([{ _id: 'antiga', contactId: ids[0] }, { _id: 'recente', contactId: ids[0] }])
    expect((await contactConversationIds(ctx(true) as never, ids)).get(String(ids[0]))).toBe('recente')
  })

  it('sem conversations.view: nenhuma conversa e nenhuma consulta', async () => {
    expect((await contactConversationIds(ctx(false) as never, ids)).size).toBe(0)
    expect(mocks.find).not.toHaveBeenCalled()
  })
})
