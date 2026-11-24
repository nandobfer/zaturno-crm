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
    expect(screen.getByTestId('dica').textContent).toBe('ComercialNome verificado: Acme PneusNúmero: +55 41 4000-0000Situação: Ativo')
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
