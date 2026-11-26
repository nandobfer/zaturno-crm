/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'

vi.mock('framer-motion', () => framerMotionMock())
// A dica é do Radix (abre no hover); aqui o conteúdo fica visível para conferir o texto.
vi.mock('@/components/zaturno/tooltip', () => ({
  Tooltip: ({ content, children }: { content: React.ReactNode; children: React.ReactNode }) => (
    <span>
      {children}
      <span data-testid="dica">{content}</span>
    </span>
  ),
}))

import { ConversationNumberBadge } from '@/features/conversations/components/ConversationNumberBadge'

const NUMERO = { id: 'n1', titulo: 'Comercial', nomeVerificado: 'Acme Pneus', exibicao: '+55 41 4000-0000', situacao: 'conectada' as const, ativo: true, removido: false }

afterEach(() => cleanup())

describe('selo do número da conversa (ZC-37)', () => {
  it('mostra o nome do número e, na dica, nome, nome verificado, número e situação', () => {
    render(<ConversationNumberBadge numero={NUMERO} focusable />)
    const badge = screen.getByLabelText('Número Comercial (Ativo)')
    expect(badge.textContent).toBe('Comercial')
    expect(badge.getAttribute('tabindex')).toBe('0')
    // ZC-47: cabeçalho, número, nome verificado e situação (sem canal no DTO antigo, sem a linha da origem).
    expect(screen.getByTestId('dica').textContent).toBe('ComercialNúmero: +55 41 4000-0000Nome verificado: Acme PneusSituação: Ativo')
  })

  it('ZC-47: número da Meta com o ícone de oficial e "WhatsApp oficial (Meta)"; instância com o ícone de celular, perfil e conexão', () => {
    render(<ConversationNumberBadge numero={{ ...NUMERO, canal: 'meta', conectada: null }} />)
    expect(document.querySelector('[data-icone]')?.getAttribute('data-icone')).toBe('oficial')
    expect(screen.getByTestId('dica').textContent).toContain('WhatsApp oficial (Meta)')
    expect(screen.getByTestId('dica').textContent).toContain('Situação: Ativo')
    cleanup()
    render(<ConversationNumberBadge numero={{ ...NUMERO, titulo: 'Loja', canal: 'web', conectada: true, nomeVerificado: 'Ana' }} />)
    expect(document.querySelector('[data-icone]')?.getAttribute('data-icone')).toBe('celular')
    const dica = screen.getByTestId('dica').textContent
    expect(dica).toContain('WhatsApp Web')
    expect(dica).toContain('Perfil: Ana')
    expect(dica).toContain('Situação: Conectada')
    expect(screen.getByLabelText('Número Loja (WhatsApp Web, Conectada)')).toBeTruthy()
    cleanup()
    render(<ConversationNumberBadge numero={{ ...NUMERO, titulo: 'Loja', canal: 'web', conectada: false }} />)
    expect(screen.getByTestId('dica').textContent).toContain('Situação: Desconectada')
    cleanup()
    render(<ConversationNumberBadge numero={{ ...NUMERO, titulo: 'Loja', canal: 'web', conectada: false, removido: true }} />)
    expect(screen.getByTestId('dica').textContent).toContain('Situação: Removido')
  })

  it('número desativado ou removido aparece riscado com a situação; conversa sem número diz "Sem número"', () => {
    render(<ConversationNumberBadge numero={{ ...NUMERO, ativo: false }} />)
    const disabled = screen.getByLabelText('Número Comercial (Desativado)')
    expect(disabled.classList.contains('line-through')).toBe(true)
    expect(disabled.hasAttribute('tabindex')).toBe(false)
    cleanup()
    render(<ConversationNumberBadge numero={{ ...NUMERO, removido: true }} />)
    expect(screen.getByTestId('dica').textContent).toContain('Situação: Removido')
    cleanup()
    render(<ConversationNumberBadge numero={null} />)
    expect(screen.getByLabelText('Sem número').textContent).toBe('Sem número')
    expect(screen.getByTestId('dica').textContent).toBe('Conversa sem número de WhatsApp.')
  })
})
