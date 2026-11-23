/**
 * @vitest-environment happy-dom
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'

vi.mock('framer-motion', () => framerMotionMock())

import { AssistantMessage, UserMessage } from '@/features/assistant/components/chat/AssistantMessageItem'
import type { AssistantAvatarSettings } from '@/features/assistant/avatar'
import type { AssistantMessageDto, AssistantStepPart } from '@/features/assistant/types'

afterEach(cleanup)

const message = (overrides: Partial<AssistantMessageDto> = {}): AssistantMessageDto => ({ id: 'a1', role: 'assistant', kind: 'message', text: '', clientMessageId: null, parts: [], status: 'complete', errorCode: null, createdAt: new Date().toISOString(), ...overrides })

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
    // Linha única: mostra o passo atual (o último do bloco) e a falha em frase humana.
    expect(text).toContain('Atualizando usuários')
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

const step = (id: string, label: string, overrides: Partial<AssistantStepPart> = {}): AssistantStepPart => ({ type: 'step', id, label, state: 'done', errorCode: null, confirmation: null, ...overrides })

describe('passos numa linha única (ZC-25)', () => {
  const nine = Array.from({ length: 9 }, (_, index) => step(`s${index + 1}`, index % 2 ? 'Consultando sua conta' : 'Consultando a documentação do CRM'))

  it('9 passos viram uma linha só, com o rótulo do último e "9 ações"', () => {
    render(<AssistantMessage parts={nine} />)
    expect(screen.getAllByTestId('assistant-step')).toHaveLength(1)
    expect(screen.getByTestId('assistant-activity-label').textContent).toBe('Consultando a documentação do CRM')
    expect(screen.getByTestId('assistant-activity-count').textContent).toContain('9 ações')
    expect(screen.getByLabelText('Concluído')).toBeTruthy()
  })

  it('um passo só: sem contador', () => {
    render(<AssistantMessage parts={[step('s1', 'Consultando clientes')]} />)
    expect(screen.queryByTestId('assistant-activity-count')).toBeNull()
  })

  it('em andamento: o rótulo troca para a ferramenta atual e uma única região anuncia', () => {
    const { rerender } = render(<AssistantMessage parts={[step('s1', 'Consultando clientes', { state: 'running' })]} streaming />)
    expect(screen.getByTestId('assistant-activity-label').textContent).toBe('Consultando clientes…')
    rerender(<AssistantMessage parts={[step('s1', 'Consultando clientes'), step('s2', 'Consultando a agenda', { state: 'running' })]} streaming />)
    expect(screen.getByTestId('assistant-activity-label').textContent).toBe('Consultando a agenda…')
    expect(screen.getByLabelText('Em andamento')).toBeTruthy()
    expect(screen.getAllByTestId('assistant-activity-status')).toHaveLength(1)
    expect(screen.getByTestId('assistant-activity-status').getAttribute('aria-live')).toBe('polite')
    expect(screen.getByTestId('assistant-activity-status').textContent).toBe('Executando ações…')
  })

  it('turno seguindo depois do passo: "Pensando…" dentro da linha, sem indicador separado', () => {
    render(<AssistantMessage parts={nine} streaming thinking />)
    expect(screen.getByTestId('assistant-activity-label').textContent).toBe('Pensando…')
    expect(screen.getByTestId('assistant-activity-count').textContent).toContain('9 ações')
    expect(screen.queryAllByRole('status')).toHaveLength(0)
  })

  it('pensando antes do primeiro passo e depois de um texto: indicador separado como antes', () => {
    const { rerender } = render(<AssistantMessage parts={[]} streaming thinking />)
    expect(screen.getByRole('status').textContent).toContain('Pensando')
    rerender(<AssistantMessage parts={[step('s1', 'Consultando clientes'), { type: 'text', text: 'Achei.' }]} streaming thinking />)
    expect(screen.getByRole('status').textContent).toContain('Pensando')
  })

  it('falha no meio continua visível na linha depois de outro passo dar certo', () => {
    const { container } = render(<AssistantMessage parts={[step('s1', 'Atualizando usuários', { state: 'error', errorCode: 'FORBIDDEN' }), step('s2', 'Consultando clientes')]} />)
    expect(screen.getAllByTestId('assistant-step')).toHaveLength(1)
    expect(container.textContent).toContain('Seu perfil não permite fazer isso por aqui.')
    expect(screen.getByTestId('assistant-activity-status').textContent).toBe('Uma ação não deu certo')
    expect(container.textContent).not.toContain('FORBIDDEN')
  })

  it('confirmação quebra o bloco: linha, card com Confirmar/Cancelar e outra linha', () => {
    const onDecide = vi.fn()
    render(<AssistantMessage parts={[step('a', 'Consultando produtos'), step('b', 'Atualizando produtos', { confirmation: { actionId: 'act-2', summary: 'Exclui a Caneta', status: 'pending' } }), step('c', 'Consultando clientes')]} onDecide={onDecide} />)
    expect(screen.getAllByTestId('assistant-step')).toHaveLength(2)
    expect(screen.getAllByTestId('assistant-confirmation-card')).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }))
    expect(onDecide).toHaveBeenCalledWith('act-2', 'confirm')
  })

  it('movimento reduzido: o rótulo novo aparece direto, sem depender da animação', () => {
    const { rerender } = render(<AssistantMessage parts={[step('s1', 'Consultando clientes', { state: 'running' })]} streaming />)
    rerender(<AssistantMessage parts={[step('s1', 'Consultando clientes'), step('s2', 'Consultando a agenda', { state: 'running' })]} streaming />)
    expect(screen.getAllByTestId('assistant-activity-label')).toHaveLength(1)
  })
})

describe('avatar das respostas com a marca do Zaturno (ZC-32)', () => {
  it('toda resposta mostra a marca, nunca o robô, em streaming, concluída, interrompida e com erro', () => {
    const { container, rerender } = render(<AssistantMessage parts={[step('s1', 'Consultando clientes', { state: 'running' })]} streaming />)
    expect(screen.getByTestId('assistant-avatar')).toBeTruthy()
    expect(screen.getByTestId('assistant-mark')).toBeTruthy()
    expect(container.querySelector('.lucide-bot')).toBeNull()

    rerender(<AssistantMessage parts={[step('s2', 'Consultando clientes')]} />)
    expect(screen.getByTestId('assistant-avatar')).toBeTruthy()

    rerender(<AssistantMessage parts={[]} message={message({ status: 'interrupted', errorCode: 'interrupted' })} />)
    expect(screen.getByTestId('assistant-avatar')).toBeTruthy()

    rerender(<AssistantMessage parts={[]} message={message({ status: 'error', errorCode: 'provider' })} />)
    expect(screen.getByTestId('assistant-avatar')).toBeTruthy()
    expect(container.querySelector('.lucide-bot')).toBeNull()
  })

  it('aplica tamanho, espaçamentos, opacidade e fundo configurados; o avatar segue decorativo', () => {
    const avatar: AssistantAvatarSettings = { size: 40, markWidth: 90, gap: 4, offsetY: -2, background: 'strong', ring: 'none', opacity: 70 }
    const { container } = render(<AssistantMessage parts={[step('s1', 'Consultando clientes')]} avatar={avatar} />)
    const row = container.firstElementChild as HTMLElement
    expect(row.style.gap).toBe('4px')
    const el = screen.getByTestId('assistant-avatar')
    expect(el.getAttribute('aria-hidden')).toBe('true')
    expect(el.style.width).toBe('40px')
    expect(el.style.height).toBe('40px')
    expect(el.style.marginTop).toBe('-2px')
    expect(el.style.opacity).toBe('0.7')
    expect(el.classList.contains('bg-primary')).toBe(true)
    expect(el.classList.contains('ring-1')).toBe(false)
    // Fundo "Primária" (cheio) usa a versão clara da marca, sobre fundo escuro.
    expect(el.querySelector('[data-testid="zaturno-logo-dark"]')).not.toBeNull()
  })
})
