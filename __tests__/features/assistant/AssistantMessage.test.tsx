/**
 * @vitest-environment happy-dom
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'

vi.mock('framer-motion', () => framerMotionMock())

import { AssistantMessage, UserMessage } from '@/features/assistant/components/chat/AssistantMessageItem'
import type { AssistantMessageDto } from '@/features/assistant/types'

afterEach(cleanup)

const message = (overrides: Partial<AssistantMessageDto> = {}): AssistantMessageDto => ({ id: 'a1', role: 'assistant', kind: 'message', text: '', parts: [], status: 'complete', errorCode: null, createdAt: new Date().toISOString(), ...overrides })

describe('chat do assistente sem termos técnicos', () => {
  it('passo concluído, passo recusado e erro do servidor viram frases humanas', () => {
    const dto = message({
      status: 'error',
      errorCode: 'provider',
      parts: [
        { type: 'step', id: 's1', label: 'Consultando clientes', state: 'done', errorCode: null, confirmation: null },
        { type: 'step', id: 's2', label: 'Atualizando usuários', state: 'error', errorCode: 'FORBIDDEN', confirmation: null },
        { type: 'text', text: 'Encontrei 3 clientes.' },
      ],
    })
    const { container } = render(<AssistantMessage parts={dto.parts} message={dto} />)
    const text = container.textContent ?? ''
    expect(text).toContain('Consultando clientes')
    expect(text).toContain('Seu perfil não permite fazer isso por aqui.')
    expect(text).toContain('Não consegui responder agora. Tente novamente em instantes.')
    for (const forbidden of ['clientes_listar', 'usuarios_editar', 'FORBIDDEN', 'openai', 'gpt', 'tokens', 'US$', 'Entrada', 'Resultado', '{', 'Error', 'stack']) expect(text).not.toContain(forbidden)
  })

  it('ação pendente mostra Confirmar e Cancelar com o resumo; decidir chama a confirmação', () => {
    const onDecide = vi.fn()
    render(<AssistantMessage parts={[{ type: 'step', id: 's1', label: 'Atualizando produtos', state: 'done', errorCode: null, confirmation: { actionId: 'act-1', summary: 'Exclui um produto do catálogo', status: 'pending' } }]} onDecide={onDecide} />)
    expect(screen.getByText('Exclui um produto do catálogo')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }))
    expect(onDecide).toHaveBeenCalledWith('act-1', 'confirm')
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(onDecide).toHaveBeenCalledWith('act-1', 'cancel')
  })

  it('interrompida: aviso humano e "Tentar novamente"', () => {
    const onRetry = vi.fn()
    render(<AssistantMessage parts={[]} message={message({ status: 'interrupted', errorCode: 'interrupted' })} onRetry={onRetry} />)
    expect(screen.getByText('Resposta interrompida.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Tentar novamente/ }))
    expect(onRetry).toHaveBeenCalled()
  })

  it('a decisão da pessoa aparece como nota', () => {
    render(<UserMessage message={message({ role: 'user', kind: 'confirmation', text: 'Confirmado: Exclui um produto' })} />)
    expect(screen.getByTestId('assistant-confirmation-pill').textContent).toContain('Confirmado: Exclui um produto')
  })
})
