import { describe, expect, it } from 'vitest'
import { isRepeated, looksLikeMenu, robotSignal, type RobotSignalInput } from '@/features/sales-agent/utils/robot-signals'

const text = (texto: string, patch: Partial<RobotSignalInput> = {}): RobotSignalInput => ({ tipo: 'text', texto, anterior: null, respostaEntre: false, ...patch })

describe('sinais do CRM de robô (ZC-69)', () => {
  it('mensagem do tipo não suportado (botão ou lista de outro robô) é robô', () => {
    expect(robotSignal({ tipo: 'unsupported', texto: null, anterior: null, respostaEntre: false })).toBe('nao_suportada')
  })

  it('texto com cara de menu automático é robô', () => {
    for (const menu of ['Digite 1 para Vendas, 2 para Financeiro', 'Escolha uma opção abaixo', 'Para falar com um atendente, digite 0', 'Atendimento automático: estamos fora do horário', 'Esta é uma MENSAGEM AUTOMÁTICA']) {
      expect(robotSignal(text(menu))).toBe('menu')
    }
  })

  it('texto normal de pessoa ou de outra IA conversando não é robô', () => {
    expect(robotSignal(text('oi, vocês têm pneu 295?'))).toBeNull()
    expect(robotSignal(text('Olá! Sou a assistente virtual da Transportes X. Pode me dizer a medida do pneu que vocês procuram?'))).toBeNull()
    expect(robotSignal(text('quero falar com um atendente'))).toBeNull()
    // Lista numerada sozinha não basta.
    expect(looksLikeMenu('1) pneu 295 2) pneu 275')).toBe(false)
  })

  it('D2: repetição idêntica sem resposta entre é robô; "sim" curto com resposta entre continua sendo atendido', () => {
    const anterior = { tipo: 'text', texto: 'sim' }
    expect(robotSignal(text('Sim ', { anterior, respostaEntre: false }))).toBe('repetida')
    expect(robotSignal(text('sim', { anterior, respostaEntre: true }))).toBeNull()
  })

  it('D2: texto de 20+ caracteres repetido conta mesmo com resposta entre', () => {
    const repeated = 'Olá, obrigado pelo contato com a Transportes X'
    expect(isRepeated(text(repeated, { anterior: { tipo: 'text', texto: repeated }, respostaEntre: true }))).toBe(true)
    expect(isRepeated(text(repeated, { anterior: { tipo: 'text', texto: 'outra coisa' }, respostaEntre: false }))).toBe(false)
  })

  it('toque em botão que nós enviamos nunca é robô, nem repetido', () => {
    expect(robotSignal({ tipo: 'button_reply', texto: 'Digite 1', anterior: { tipo: 'button_reply', texto: 'Digite 1' }, respostaEntre: false })).toBeNull()
  })

  it('áudio e foto sem texto seguem como hoje', () => {
    expect(robotSignal({ tipo: 'media', texto: null, anterior: null, respostaEntre: false })).toBeNull()
  })
})
