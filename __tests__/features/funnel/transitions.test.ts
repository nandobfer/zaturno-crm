import { describe, expect, it } from 'vitest'
import { checkTransition } from '@/features/funnel/utils/transitions'

describe('transições do funil', () => {
  it('Convertido só manualmente (de qualquer etapa do quadro), nunca automático', () => {
    expect(checkTransition({ from: 'venda_quente', to: 'convertido', path: 'arrastar' })).toMatchObject({ ok: true, requires: 'funnel.move' })
    expect(checkTransition({ from: 'lead', to: 'convertido', path: 'card' })).toMatchObject({ ok: true, requires: 'funnel.move' })
    expect(checkTransition({ from: 'venda_quente', to: 'convertido', path: 'automatico' })).toMatchObject({ ok: false, code: 'CONVERTED_MANUAL' })
    expect(checkTransition({ from: 'prospeccao', to: 'convertido', path: 'vinculo' })).toMatchObject({ ok: false })
  })

  it('Perdido exige motivo e fluxo próprio (não por arraste)', () => {
    expect(checkTransition({ from: 'lead', to: 'perdido', path: 'card' })).toMatchObject({ ok: false, code: 'LOST_REASON_REQUIRED' })
    expect(checkTransition({ from: 'lead', to: 'perdido', path: 'card', motivoPerda: 'Preço' })).toMatchObject({ ok: true, requires: 'funnel.mark_lost' })
    expect(checkTransition({ from: 'lead', to: 'perdido', path: 'arrastar', motivoPerda: 'Preço' })).toMatchObject({ ok: false, code: 'LOST_FLOW' })
  })

  it('arrastar para Opt-out é recusado; opt-out automático é aceito', () => {
    expect(checkTransition({ from: 'lead', to: 'opt_out', path: 'arrastar' })).toMatchObject({ ok: false, code: 'OPT_OUT_FLOW' })
    expect(checkTransition({ from: 'lead', to: 'opt_out', path: 'automatico' })).toMatchObject({ ok: true })
    expect(checkTransition({ from: 'opt_out', to: 'lead', path: 'card' })).toMatchObject({ ok: false, code: 'OPT_OUT_LOCKED' })
  })

  it('reabertura (perdido → lead; sair de convertido) é manual e exige funnel.reopen', () => {
    expect(checkTransition({ from: 'perdido', to: 'lead', path: 'card' })).toEqual({ ok: true, eventType: 'reabertura', requires: 'funnel.reopen' })
    expect(checkTransition({ from: 'convertido', to: 'lead', path: 'arrastar' })).toMatchObject({ ok: true, eventType: 'reabertura' })
    expect(checkTransition({ from: 'convertido', to: 'venda_quente', path: 'arrastar' })).toEqual({ ok: true, eventType: 'reabertura', requires: 'funnel.reopen' })
    expect(checkTransition({ from: 'convertido', to: 'prospeccao', path: 'card' })).toMatchObject({ ok: true, eventType: 'reabertura' })
    expect(checkTransition({ from: 'perdido', to: 'lead', path: 'automatico' })).toMatchObject({ ok: false })
    expect(checkTransition({ from: 'perdido', to: 'venda_quente', path: 'card' })).toMatchObject({ ok: false })
  })

  it('movimento manual é livre entre as colunas do quadro, em qualquer direção (regressão: arrastar Prospecção → Lead era recusado)', () => {
    expect(checkTransition({ from: 'prospeccao', to: 'lead', path: 'arrastar' })).toEqual({ ok: true, eventType: 'etapa', requires: 'funnel.move' })
    expect(checkTransition({ from: 'prospeccao', to: 'venda_quente', path: 'arrastar' })).toMatchObject({ ok: true, requires: 'funnel.move' })
    expect(checkTransition({ from: 'lead', to: 'prospeccao', path: 'arrastar' })).toMatchObject({ ok: true, requires: 'funnel.move' })
    expect(checkTransition({ from: 'venda_quente', to: 'lead', path: 'card' })).toMatchObject({ ok: true, requires: 'funnel.move' })
  })

  it('automático só avança: resposta leva a Lead e 1ª cotação a Venda quente; nunca volta etapa', () => {
    expect(checkTransition({ from: 'prospeccao', to: 'lead', path: 'automatico' })).toMatchObject({ ok: true, requires: null })
    expect(checkTransition({ from: 'lead', to: 'venda_quente', path: 'automatico' })).toMatchObject({ ok: true, requires: null })
    expect(checkTransition({ from: 'prospeccao', to: 'venda_quente', path: 'automatico' })).toMatchObject({ ok: true, requires: null })
    expect(checkTransition({ from: 'venda_quente', to: 'lead', path: 'automatico' })).toMatchObject({ ok: false })
    expect(checkTransition({ from: 'lead', to: 'prospeccao', path: 'automatico' })).toMatchObject({ ok: false })
  })

  it('"Vincular e converter em lead" leva Prospecção → Lead (caminho vinculo), mas não pula etapas', () => {
    expect(checkTransition({ from: 'prospeccao', to: 'lead', path: 'vinculo' })).toMatchObject({ ok: true, requires: null })
    expect(checkTransition({ from: 'prospeccao', to: 'convertido', path: 'vinculo' })).toMatchObject({ ok: false })
    expect(checkTransition({ from: 'lead', to: 'opt_out', path: 'vinculo' })).toMatchObject({ ok: false })
  })

  it('ação em lote (caminho lote) segue as regras do card: perder com motivo, reabrir, mover; nunca Opt-out', () => {
    expect(checkTransition({ from: 'lead', to: 'perdido', path: 'lote', motivoPerda: 'Sem retorno' })).toMatchObject({ ok: true, requires: 'funnel.mark_lost' })
    expect(checkTransition({ from: 'lead', to: 'perdido', path: 'lote' })).toMatchObject({ ok: false, code: 'LOST_REASON_REQUIRED' })
    expect(checkTransition({ from: 'perdido', to: 'lead', path: 'lote' })).toMatchObject({ ok: true, eventType: 'reabertura' })
    expect(checkTransition({ from: 'venda_quente', to: 'lead', path: 'lote' })).toMatchObject({ ok: true, requires: 'funnel.move' })
    expect(checkTransition({ from: 'lead', to: 'opt_out', path: 'lote' })).toMatchObject({ ok: false })
  })

  it('reordenar na mesma coluna é sempre permitido', () => {
    expect(checkTransition({ from: 'lead', to: 'lead', path: 'arrastar' })).toMatchObject({ ok: true })
  })
})
