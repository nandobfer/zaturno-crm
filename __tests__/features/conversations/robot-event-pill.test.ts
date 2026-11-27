import { describe, expect, it } from 'vitest'
import { eventLabel } from '@/features/conversations/components/EventPill'

describe('pílula "agente_robo" (ZC-69)', () => {
  it('diz que o agente não respondeu por remetente automático, com o motivo sem termo técnico', () => {
    const label = (motivo: string) => eventLabel({ tipo: 'agente_robo', dados: { motivo }, userNome: null })
    expect(label('nao_suportada')).toBe('O agente não respondeu: remetente automático (mensagem de botão ou lista)')
    expect(label('repetida')).toBe('O agente não respondeu: remetente automático (mensagem repetida)')
    expect(label('menu')).toBe('O agente não respondeu: remetente automático (menu automático)')
    expect(label('ia')).toBe('O agente não respondeu: remetente automático (reconhecido pela IA)')
    expect(eventLabel({ tipo: 'agente_robo', dados: {}, userNome: null })).toBe('O agente não respondeu: remetente automático')
  })
})
