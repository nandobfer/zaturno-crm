// @vitest-environment happy-dom

import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))

import { ConversationFilters } from '@/features/conversations/components/ConversationFilters'
import { ConversationList } from '@/features/conversations/components/ConversationList'
import { bolsaoCitiesParam, DEFAULT_CONVERSATION_FILTERS, type ConversationListFilters } from '@/features/conversations/hooks/useConversations'
import { buildConversationListFilter } from '@/features/conversations/services/conversation-query'
import { conversationListQuerySchema } from '@/features/conversations/schemas'
import { listKeepsOwner } from '@/features/conversations/utils/assignment-cache'
import { companyCtx, IDS } from '../../helpers/auth'

afterEach(cleanup)

const renderFilters = (values: ConversationListFilters, bolsaoVisible = true) => {
  const onChange = vi.fn()
  render(<ConversationFilters values={values} onChange={onChange} branches={[]} members={[]} showScopeFilters={false} bolsao={{ visible: bolsaoVisible, total: 3 }} />)
  return onChange
}

describe('Atendimento: filtro "Minhas"', () => {
  it('chip alternável que combina com os demais (ex.: Minhas + Não lidas)', () => {
    const onChange = renderFilters({ ...DEFAULT_CONVERSATION_FILTERS, filtro: 'nao_lidas' })
    const chip = screen.getByRole('button', { name: 'Minhas' })
    expect(chip.getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(chip)
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ minhas: '1', filtro: 'nao_lidas' }))
  })

  it('"Minhas" e "Bolsão" se excluem', () => {
    let onChange = renderFilters({ ...DEFAULT_CONVERSATION_FILTERS, filtro: 'bolsao' })
    fireEvent.click(screen.getByRole('button', { name: 'Minhas' }))
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ minhas: '1', filtro: 'todas' }))
    cleanup()
    onChange = renderFilters({ ...DEFAULT_CONVERSATION_FILTERS, minhas: '1' })
    fireEvent.click(screen.getByRole('button', { name: /Bolsão/ }))
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ minhas: '', filtro: 'bolsao' }))
  })

  it('sem "Ver o Bolsão", o chip Bolsão não aparece (o "Minhas" sim)', () => {
    renderFilters(DEFAULT_CONVERSATION_FILTERS, false)
    expect(screen.queryByRole('button', { name: /Bolsão/ })).toBeNull()
    expect(screen.getByRole('button', { name: 'Minhas' })).toBeTruthy()
  })

  it('no servidor, restringe às conversas em que a pessoa é a responsável', async () => {
    const query = conversationListQuerySchema.parse({ minhas: '1', filtro: 'nao_lidas' })
    const and = await buildConversationListFilter(companyCtx(['vendedor']), query)
    expect(and.some((part) => String((part as { responsavelId?: unknown }).responsavelId) === IDS.user)).toBe(true)
    expect(JSON.stringify(and)).toContain(`"naoLidas.total":{"$gt":0},"responsavelId":{"$in":[null,"${IDS.user}"]}`)
    expect(conversationListQuerySchema.safeParse({ minhas: '0' }).success).toBe(false)
  })

  it('cache otimista: em "Minhas", a conversa só fica se o novo responsável for quem olha', () => {
    const minhas = { ...DEFAULT_CONVERSATION_FILTERS, minhas: '1' as const }
    expect(listKeepsOwner(minhas, 'outro', 'eu')).toBe(false)
    expect(listKeepsOwner(minhas, 'eu', 'eu')).toBe(true)
    expect(listKeepsOwner(DEFAULT_CONVERSATION_FILTERS, 'outro', 'eu')).toBe(true)
  })

  it('estado vazio próprio', () => {
    render(<ConversationList items={[]} activeId={null} onSelect={vi.fn()} isLoading={false} isError={false} onRetry={vi.fn()} hasMore={false} loadingMore={false} onLoadMore={vi.fn()} filtered minhas />)
    expect(screen.getByText('Nenhuma conversa com você')).toBeTruthy()
  })
})

describe('Atendimento: filtro Cidade no Bolsão (issue #245)', () => {
  const renderWithCities = (values: ConversationListFilters) => {
    const onChange = vi.fn()
    render(<ConversationFilters values={values} onChange={onChange} branches={[]} members={[]} showScopeFilters={false} bolsao={{ visible: true, total: 3, cidades: ['Cascavel', 'Toledo'] }} />)
    return onChange
  }

  it('só aparece com o chip Bolsão ativo', () => {
    renderWithCities(DEFAULT_CONVERSATION_FILTERS)
    expect(screen.queryByText('Todas as cidades')).toBeNull()
    cleanup()
    renderWithCities({ ...DEFAULT_CONVERSATION_FILTERS, filtro: 'bolsao' })
    expect(screen.getByText('Todas as cidades')).toBeTruthy()
  })

  it('sair do Bolsão (outro chip ou "Minhas") limpa as cidades', () => {
    let onChange = renderWithCities({ ...DEFAULT_CONVERSATION_FILTERS, filtro: 'bolsao', cidade: ['Toledo'] })
    fireEvent.click(screen.getByRole('button', { name: 'Não lidas' }))
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ filtro: 'nao_lidas', cidade: [] }))
    cleanup()
    onChange = renderWithCities({ ...DEFAULT_CONVERSATION_FILTERS, filtro: 'bolsao', cidade: ['Toledo'] })
    fireEvent.click(screen.getByRole('button', { name: 'Minhas' }))
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ minhas: '1', filtro: 'todas', cidade: [] }))
  })

  it('a cidade vai na URL e na API só com o chip Bolsão', () => {
    expect(bolsaoCitiesParam({ filtro: 'bolsao', cidade: ['Toledo', 'Cascavel'] })).toBe('Toledo,Cascavel')
    expect(bolsaoCitiesParam({ filtro: 'todas', cidade: ['Toledo'] })).toBeUndefined()
    expect(bolsaoCitiesParam({ filtro: 'bolsao', cidade: [] })).toBeUndefined()
    expect(conversationListQuerySchema.parse({ filtro: 'bolsao', cidade: ['Toledo'] }).cidade).toEqual(['Toledo'])
  })
})
