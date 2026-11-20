import { describe, expect, it } from 'vitest'
import { buildHandoffSummary, playLine } from '@/features/sales-agent/utils/summary'
import { fallbackSummary, parseFormattedMemory, truncateAtWord } from '@/features/ai/summary'
import { parseSuggestion } from '@/features/sales-agent/services/cards-service'

const input = {
  motivo: 'Pedido de cotação',
  segmento: 'recorrente' as const,
  grupo: 'jogadas' as const,
  qualificacao: [{ informacao: 'Medida', valor: '295/80', origem: 'foto' as const, confirmada: true }],
  considerados: ['Pneu A', 'Pneu B'],
  escolhidos: [{ nome: 'Pneu A', quantidade: 24, ofertaExtra: false }, { nome: 'Pneu C', quantidade: null, ofertaExtra: true }],
  jogadas: [{ jogada: 'subir_familia' as const, situacao: 'nao_oferecida' as const, motivo: 'limite' as const, detalhe: '' }],
  perfilIndisponivel: false,
  frota: [{ segmento: 'Cavalo', quantidade: 'poucos' }],
  semCliente: false,
  indisponivel: false,
  cotacao: 'COT-000045',
}

describe('nota de resumo da passagem', () => {
  it('mostra necessidade, opções, escolhidos, oportunidades e a cotação', () => {
    const summary = buildHandoffSummary(input)
    expect(summary.texto).toContain('Motivo: Pedido de cotação')
    expect(summary.texto).toContain('• Medida: 295/80\n')
    expect(summary.texto).not.toContain('(Foto)')
    expect(summary.texto).toContain('Pneu A × 24')
    expect(summary.texto).toContain('Pneu C × 1 (quantidade a confirmar) · oferta extra')
    expect(summary.texto).toContain('Subir de família — Identificada e não oferecida (limite atingido)')
    expect(summary.texto).toContain('Cotação montada: COT-000045')
  })

  it('sem cliente pede o vínculo; fonte fora avisa', () => {
    const summary = buildHandoffSummary({ ...input, semCliente: true, perfilIndisponivel: true, cotacao: null })
    expect(summary.texto).toContain('Vincule o contato a um cliente')
    expect(summary.texto).toContain('Histórico de compras indisponível neste atendimento.')
  })

  it('agente indisponível: só o motivo e o que foi registrado', () => {
    const summary = buildHandoffSummary({ ...input, motivo: 'Agente indisponível', indisponivel: true })
    expect(summary.texto).not.toContain('Oportunidades')
    expect(summary.texto).toContain('Medida: 295/80')
  })

  it('cada informação aparece uma vez, no formato "rótulo: valor", com "a confirmar" depois do valor (regressão DEF-11)', () => {
    const summary = buildHandoffSummary({
      ...input,
      qualificacao: [
        { informacao: 'Cidade e UF de entrega: Pato Branco/PR', valor: 'Pato Branco/PR', origem: 'texto', confirmada: true },
        { informacao: 'Quantidade de pneus: 4', valor: '4', origem: 'texto', confirmada: true },
        { informacao: 'uso a confirmar', valor: 'Caminhonete Hilux 2020', origem: 'texto', confirmada: true },
      ],
    })
    expect(summary.texto).toContain('• Cidade e UF de entrega: Pato Branco/PR\n')
    expect(summary.texto).toContain('• Quantidade de pneus: 4\n')
    expect(summary.texto).toContain('• Uso: Caminhonete Hilux 2020 · a confirmar')
    expect(summary.texto).not.toContain('Pato Branco/PR: Pato Branco/PR')
    expect(summary.texto).not.toContain('4: 4')
    expect(summary.necessidade).toBe('Cidade e UF de entrega: Pato Branco/PR; Quantidade de pneus: 4; Uso: Caminhonete Hilux 2020 · a confirmar')
  })

  it('linha de jogada aceita', () => {
    expect(playLine({ jogada: 'recompra', situacao: 'aceita', motivo: null, detalhe: '' })).toBe('Recompra — Oferecida e aceita')
  })
})

describe('uso "Resumo" (memórias)', () => {
  it('lê o JSON do modelo com cerca de código', () => {
    expect(parseFormattedMemory('```json\n{"texto":"Não  atendemos frota grande.","resumo":"**Frota grande** fora"}\n```', 80)).toEqual({ texto: 'Não atendemos frota grande.', resumo: 'Frota grande fora' })
    expect(parseFormattedMemory('sem json', 80)).toBeNull()
  })

  it('resumo de reserva corta em palavra', () => {
    expect(fallbackSummary('Atenda sempre com cordialidade. Depois cite a linha.', 80)).toBe('Atenda sempre com cordialidade')
    expect(truncateAtWord('uma frase bem comprida para cortar', 15)).toBe('uma frase bem…')
  })

  it('sugestão de ficha exige "para que serve"', () => {
    expect(parseSuggestion('{"paraQueServe":"Uso rodoviário","diferenciais":["Durável", ""]}')).toEqual({ paraQueServe: 'Uso rodoviário', quandoIndicar: '', quandoNaoIndicar: '', diferenciais: ['Durável'] })
    expect(parseSuggestion('{"quandoIndicar":"x"}')).toBeNull()
  })
})
