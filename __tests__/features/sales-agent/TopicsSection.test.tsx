/** @vitest-environment happy-dom */

import React from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { useForm } from 'react-hook-form'
import { describe, expect, it, vi } from 'vitest'
import { framerMotionMock } from '../../helpers/framer-motion'

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('@/features/sales-agent/components/settings/useSectionForm', () => ({
  useSectionForm: (_section: string, _resolver: unknown, saved: Record<string, unknown>) => ({ form: useForm({ defaultValues: saved }), dirty: false, submit: vi.fn(), pending: false, undo: vi.fn() }),
}))

import { TopicsSection } from '@/features/sales-agent/components/settings/TopicsSection'
import { DEFAULT_SALES_AGENT_CONFIG } from '@/features/sales-agent/schemas'
import { TRIGGER_OFF_NOTICES } from '@/features/sales-agent/constants'

const PERSON_TRIGGER_OFF_NOTICE = TRIGGER_OFF_NOTICES.pediu_pessoa!

const triggerSwitch = (label: string) => {
  const row = screen.getByText(label).closest('div')!
  return row.querySelector('input[type="checkbox"]') as HTMLInputElement
}

describe('aba Assuntos e passagem — gatilhos de passagem', () => {
  it('os cinco gatilhos antes fixos aparecem como switches ligados, sem cadeado', () => {
    render(<TopicsSection saved={DEFAULT_SALES_AGENT_CONFIG.assuntos} onDirtyChange={vi.fn()} />)
    expect(screen.queryByText('Gatilhos fixos')).toBeNull()
    expect(screen.getByText('Gatilhos de passagem')).toBeTruthy()
    for (const label of ['Pedido de cotação', 'Pedido de preço', 'Quer comprar', 'Pediu uma pessoa', 'Não entendeu']) {
      expect(triggerSwitch(label).checked).toBe(true)
    }
    expect(screen.queryByText(PERSON_TRIGGER_OFF_NOTICE)).toBeNull()
  })

  it('desligar "Pediu uma pessoa" mostra o aviso; religar esconde', () => {
    render(<TopicsSection saved={DEFAULT_SALES_AGENT_CONFIG.assuntos} onDirtyChange={vi.fn()} />)
    fireEvent.click(triggerSwitch('Pediu uma pessoa'))
    expect(triggerSwitch('Pediu uma pessoa').checked).toBe(false)
    expect(screen.getByText(PERSON_TRIGGER_OFF_NOTICE)).toBeTruthy()
    fireEvent.click(triggerSwitch('Pediu uma pessoa'))
    expect(screen.queryByText(PERSON_TRIGGER_OFF_NOTICE)).toBeNull()
  })

  it('gatilho salvo desligado abre desligado', () => {
    const saved = { ...DEFAULT_SALES_AGENT_CONFIG.assuntos, gatilhos: { ...DEFAULT_SALES_AGENT_CONFIG.assuntos.gatilhos, nao_entendeu: false } }
    render(<TopicsSection saved={saved} onDirtyChange={vi.fn()} />)
    expect(triggerSwitch('Não entendeu').checked).toBe(false)
    expect(triggerSwitch('Pedido de preço').checked).toBe(true)
  })

  it('desligar "Pedido de cotação" esconde preço e compra e mostra a validade; religar mostra os dois desligados', () => {
    render(<TopicsSection saved={DEFAULT_SALES_AGENT_CONFIG.assuntos} onDirtyChange={vi.fn()} />)
    expect(screen.queryByLabelText(/Validade da cotação enviada pelo agente/)).toBeNull()
    fireEvent.click(triggerSwitch('Pedido de cotação'))
    expect(screen.queryByText('Pedido de preço')).toBeNull()
    expect(screen.queryByText('Quer comprar')).toBeNull()
    expect(screen.getByText(TRIGGER_OFF_NOTICES.pedido_cotacao!)).toBeTruthy()
    expect(screen.getByLabelText(/Validade da cotação enviada pelo agente/)).toBeTruthy()
    fireEvent.click(triggerSwitch('Pedido de cotação'))
    expect(triggerSwitch('Pedido de preço').checked).toBe(false)
    expect(triggerSwitch('Quer comprar').checked).toBe(false)
    expect(screen.getByText(TRIGGER_OFF_NOTICES.pedido_preco!)).toBeTruthy()
  })

  it('cotação salva desligada abre sem preço e compra, com a validade salva', () => {
    const saved = { ...DEFAULT_SALES_AGENT_CONFIG.assuntos, gatilhos: { ...DEFAULT_SALES_AGENT_CONFIG.assuntos.gatilhos, pedido_cotacao: false, pedido_preco: false, quer_comprar: false }, cotacaoPrazoDias: 7 }
    render(<TopicsSection saved={saved} onDirtyChange={vi.fn()} />)
    expect(screen.queryByText('Pedido de preço')).toBeNull()
    expect((screen.getByLabelText(/Validade da cotação enviada pelo agente/) as HTMLInputElement).value).toBe('7')
  })
})

describe('aba Assuntos e passagem — parar quando uma pessoa responder (ZC-51)', () => {
  const STOP = 'Parar de responder quando uma pessoa responder'
  const NOTICE = /substitui a opção "Quando alguém responder pelo celular"/

  it('vem desligado por padrão; ligar mostra que substitui a regra das instâncias e desligar esconde', () => {
    render(<TopicsSection saved={DEFAULT_SALES_AGENT_CONFIG.assuntos} onDirtyChange={vi.fn()} />)
    expect(triggerSwitch(STOP).checked).toBe(false)
    expect(screen.getByText(/Na Meta, a resposta pelo celular só é percebida em números em coexistência/)).toBeTruthy()
    expect(screen.queryByText(NOTICE)).toBeNull()
    fireEvent.click(triggerSwitch(STOP))
    expect(triggerSwitch(STOP).checked).toBe(true)
    expect(screen.getByText(NOTICE)).toBeTruthy()
    fireEvent.click(triggerSwitch(STOP))
    expect(screen.queryByText(NOTICE)).toBeNull()
  })

  it('salvo ligado abre ligado', () => {
    render(<TopicsSection saved={{ ...DEFAULT_SALES_AGENT_CONFIG.assuntos, pararAoResponder: true }} onDirtyChange={vi.fn()} />)
    expect(triggerSwitch(STOP).checked).toBe(true)
  })
})

describe('aba Assuntos e passagem — mensagens de robô (ZC-69)', () => {
  it('"Ignorar mensagens de robô" e "Confirmar com a IA" vêm ligadas por padrão', () => {
    render(<TopicsSection saved={DEFAULT_SALES_AGENT_CONFIG.assuntos} onDirtyChange={vi.fn()} robotAiAvailable />)
    expect(triggerSwitch('Ignorar mensagens de robô').checked).toBe(true)
    expect(triggerSwitch('Confirmar com a IA antes de responder').checked).toBe(true)
    expect(triggerSwitch('Confirmar com a IA antes de responder').disabled).toBe(false)
    expect(screen.getByText(/Conversar com outra IA continua permitido/)).toBeTruthy()
  })

  it('desligar a principal esconde a confirmação pela IA', () => {
    render(<TopicsSection saved={DEFAULT_SALES_AGENT_CONFIG.assuntos} onDirtyChange={vi.fn()} robotAiAvailable />)
    fireEvent.click(triggerSwitch('Ignorar mensagens de robô'))
    expect(screen.queryByText('Confirmar com a IA antes de responder')).toBeNull()
  })

  it('sem verificador na integração, a confirmação fica desabilitada com o aviso', () => {
    render(<TopicsSection saved={DEFAULT_SALES_AGENT_CONFIG.assuntos} onDirtyChange={vi.fn()} robotAiAvailable={false} />)
    expect(triggerSwitch('Confirmar com a IA antes de responder').disabled).toBe(true)
    expect(screen.getByText('A confirmação pela IA não está disponível agora; valem só os sinais do CRM.')).toBeTruthy()
  })
})
