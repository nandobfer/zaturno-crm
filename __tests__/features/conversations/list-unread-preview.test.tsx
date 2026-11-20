// @vitest-environment happy-dom

import React from 'react'
import { Types } from 'mongoose'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import type { InfiniteData } from '@tanstack/react-query'
import { framerMotionMock } from '../../helpers/framer-motion'

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))

import { ConversationListItem } from '@/features/conversations/components/ConversationListItem'
import { ContactAvatar } from '@/features/conversations/components/ContactAvatar'
import { DEFAULT_CONVERSATION_FILTERS } from '@/features/conversations/hooks/useConversations'
import { toConversationListItem, type Enrichment } from '@/features/conversations/services/conversation-query'
import { applyOwnerToList, listKeepsOwner } from '@/features/conversations/utils/assignment-cache'
import { unreadBelongsTo } from '@/features/conversations/utils/unread'
import type { ConversationListItemDto, ConversationListResponse } from '@/features/conversations/types'
import type { IConversation } from '@/lib/db/models/Conversation'

afterEach(cleanup)

const item = (over: Partial<ConversationListItemDto> = {}): ConversationListItemDto => ({
  id: 'c1', contactId: 'ct1', clientId: 'cl1', nome: 'Maria', razaoSocial: null, celular: null, previa: 'Oi', previaTipo: 'text',
  ultimaMensagemEm: new Date().toISOString(), naoLidas: 1, naoLidasDoResponsavel: false, responsavelId: 'u-fernanda', responsavelNome: 'Fernanda Alves', optOut: false, naoIdentificado: false,
  janelaExpiraEm: null, filas: [], bolsao: false, bolsaoMotivo: null, ...over,
})

const enrichment = (): Enrichment => ({ contacts: new Map(), clients: new Map(), names: new Map(), openQuoteClients: new Set(), leads: new Map() })

const conversation = (over: Partial<IConversation> = {}) =>
  ({
    _id: new Types.ObjectId(),
    companyId: new Types.ObjectId(),
    contactId: new Types.ObjectId(),
    clientId: null,
    responsavelId: null,
    ultimaMensagemPrevia: '*BLACK FRIDAY INGÁ*',
    ultimaMensagemTipo: 'template',
    ultimaMensagemEm: new Date(),
    naoLidas: [{ userId: null, total: 1 }],
    janelaExpiraEm: null,
    ...over,
  }) as unknown as IConversation

describe('prévia da última mensagem na lista (GO-DEV-807)', () => {
  it('sai sem os marcadores do WhatsApp, também nas prévias já gravadas', () => {
    expect(toConversationListItem(conversation(), enrichment(), new Date(), 'viewer').previa).toBe('BLACK FRIDAY INGÁ')
    expect(toConversationListItem(conversation({ ultimaMensagemPrevia: '5 * 2' }), enrichment(), new Date(), 'viewer').previa).toBe('5 * 2')
  })
})

describe('não lidas de outra pessoa (GO-DEV-807)', () => {
  it('a não lida é de quem olha só sem responsável ou quando ela é a responsável', () => {
    expect(unreadBelongsTo(null, 'eu')).toBe(true)
    expect(unreadBelongsTo('eu', 'eu')).toBe(true)
    expect(unreadBelongsTo('fernanda', 'eu')).toBe(false)
  })

  it('o DTO marca a não lida do responsável para quem não é o responsável', () => {
    const fernanda = new Types.ObjectId()
    const assumed = conversation({ responsavelId: fernanda, naoLidas: [{ userId: fernanda, total: 1 }] })
    expect(toConversationListItem(assumed, enrichment(), new Date(), String(new Types.ObjectId())).naoLidasDoResponsavel).toBe(true)
    expect(toConversationListItem(assumed, enrichment(), new Date(), String(fernanda)).naoLidasDoResponsavel).toBe(false)
    // Bolsão/fila: de qualquer pessoa.
    expect(toConversationListItem(conversation(), enrichment(), new Date(), 'qualquer').naoLidasDoResponsavel).toBe(false)
  })

  it('para quem não é o responsável: contador cinza com "Não lida por {nome}" e sem destaque', () => {
    render(<ConversationListItem conversation={item({ naoLidasDoResponsavel: true })} active={false} onSelect={vi.fn()} />)
    const badge = document.querySelector('[data-unread]')!
    expect(badge.getAttribute('data-unread')).toBe('owner')
    expect(badge.classList.contains('bg-primary')).toBe(false)
    expect(badge.getAttribute('aria-label')).toBe('1 não lida por Fernanda Alves')
    expect(document.querySelector('.text-primary')).toBeNull()
    expect(document.querySelector('.truncate.text-sm')!.classList.contains('font-semibold')).toBe(false)
  })

  it('para o responsável (ou sem responsável), o contador continua em destaque', () => {
    render(<ConversationListItem conversation={item()} active={false} onSelect={vi.fn()} />)
    const badge = document.querySelector('[data-unread]')!
    expect(badge.getAttribute('data-unread')).toBe('own')
    expect(badge.classList.contains('bg-primary')).toBe(true)
    expect(badge.getAttribute('aria-label')).toBe('1 não lidas')
    expect(document.querySelector('.truncate.text-sm')!.classList.contains('font-semibold')).toBe(true)
  })

  it('cache otimista: em "Não lidas", transferir a outra pessoa tira a conversa da lista', () => {
    const naoLidas = { ...DEFAULT_CONVERSATION_FILTERS, filtro: 'nao_lidas' as const }
    expect(listKeepsOwner(naoLidas, 'outro', 'eu')).toBe(false)
    expect(listKeepsOwner(naoLidas, 'eu', 'eu')).toBe(true)
  })

  it('cache otimista: o novo responsável recalcula de quem são as não lidas', () => {
    const data: InfiniteData<ConversationListResponse> = { pages: [{ items: [item({ responsavelId: null, naoLidasDoResponsavel: false })], nextCursor: null }], pageParams: [undefined] }
    const next = applyOwnerToList(data, DEFAULT_CONVERSATION_FILTERS, new Set(['c1']), { id: 'outro', nome: 'Outro' }, 'eu')
    expect(next!.pages[0]!.items[0]!.naoLidasDoResponsavel).toBe(true)
    const mine = applyOwnerToList(data, DEFAULT_CONVERSATION_FILTERS, new Set(['c1']), { id: 'eu', nome: 'Eu' }, 'eu')
    expect(mine!.pages[0]!.items[0]!.naoLidasDoResponsavel).toBe(false)
  })
})

describe('avatar com iniciais (GO-DEV-807)', () => {
  it('ignora o código do cliente no nome', () => {
    render(<ContactAvatar name="02.035.572 LOURIVAL NAZIR DE CAMPOS" />)
    expect(document.querySelector('[data-testid="contact-avatar"]')!.textContent).toBe('LN')
  })

  it('nome só com código mostra o ícone de pessoa, sem letras', () => {
    render(<ContactAvatar name="02.035.572" />)
    const avatar = document.querySelector('[data-testid="contact-avatar"]')!
    expect(avatar.textContent).toBe('')
    expect(avatar.querySelector('[data-initials-fallback="person"]')).not.toBeNull()
  })
})
