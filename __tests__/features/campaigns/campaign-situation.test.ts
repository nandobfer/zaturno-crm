import { describe, expect, it } from 'vitest'
import { campaignSituation, closedCampaignFilter, dispatchEndsAfterPeriod, dispatchExpiredReason, periodIssues, situationFilter } from '@/features/campaigns/utils/campaign-situation'
import { formatPeriod } from '@/features/campaigns/utils/period-format'

const TODAY = '2026-10-15'

describe('situação da campanha (período × envios)', () => {
  it('envios concluídos seguem "Ativa" até a data fim (inclusive) e depois "Encerrada"; sem período, encerrada', () => {
    expect(campaignSituation('concluida', '2026-10-20', TODAY)).toBe('ativa')
    expect(campaignSituation('concluida', TODAY, TODAY)).toBe('ativa')
    expect(campaignSituation('concluida', '2026-10-14', TODAY)).toBe('concluida')
    expect(campaignSituation('concluida', null, TODAY)).toBe('concluida')
  })

  it('os demais status não mudam com o período (envio em andamento continua "Em envio")', () => {
    expect(campaignSituation('em_disparo', '2026-10-01', TODAY)).toBe('em_disparo')
    expect(campaignSituation('abortada', '2026-12-01', TODAY)).toBe('abortada')
    expect(campaignSituation('agendada', null, TODAY)).toBe('agendada')
  })

  it('iniciar/retomar: período encerrado ou oferta fora de vigência bloqueiam; fim = hoje ainda vale (#133)', () => {
    const vigente = { situacao: 'vigente' as const }
    expect(dispatchExpiredReason({ periodo: { fim: '2026-10-14' }, ofertaModo: 'oferta', oferta: vigente }, TODAY)).toBe('O período da campanha terminou em 14/10/2026. Conclua os envios ou aborte a campanha.')
    expect(dispatchExpiredReason({ periodo: { fim: TODAY }, ofertaModo: 'oferta', oferta: vigente }, TODAY)).toBeNull()
    expect(dispatchExpiredReason({ periodo: { fim: TODAY }, ofertaModo: 'oferta', oferta: { situacao: 'agendada' } }, TODAY)).toBeNull()
    const offerMessage = 'A oferta da campanha não está mais vigente. Conclua os envios ou aborte a campanha.'
    expect(dispatchExpiredReason({ periodo: { fim: TODAY }, ofertaModo: 'oferta', oferta: { situacao: 'encerrada' } }, TODAY)).toBe(offerMessage)
    expect(dispatchExpiredReason({ periodo: { fim: TODAY }, ofertaModo: 'oferta', oferta: { situacao: 'inativa' } }, TODAY)).toBe(offerMessage)
    expect(dispatchExpiredReason({ periodo: { fim: TODAY }, ofertaModo: 'oferta', oferta: null }, TODAY)).toBe(offerMessage)
    // Os dois vencidos: o período tem precedência.
    expect(dispatchExpiredReason({ periodo: { fim: '2026-10-14' }, ofertaModo: 'oferta', oferta: { situacao: 'encerrada' } }, TODAY)).toContain('O período da campanha terminou')
    // Produtos avulsos, sem oferta ou campanha antiga sem período: só o período conta.
    expect(dispatchExpiredReason({ periodo: { fim: TODAY }, ofertaModo: 'produtos', oferta: null }, TODAY)).toBeNull()
    expect(dispatchExpiredReason({ periodo: null, ofertaModo: 'nenhuma', oferta: null }, TODAY)).toBeNull()
  })

  it('filtros da lista: ativa e encerrada dependem da data fim; encerrada inclui abortada', () => {
    expect(situationFilter(['ativa'], TODAY)).toEqual({ $or: [{ status: 'concluida', 'periodo.fim': { $gte: TODAY } }] })
    expect(situationFilter(['concluida', 'rascunho'], TODAY)).toEqual({
      $or: [{ status: { $in: ['rascunho'] } }, { status: 'concluida', $or: [{ 'periodo.fim': null }, { 'periodo.fim': { $lt: TODAY } }] }],
    })
    expect(closedCampaignFilter(TODAY)).toEqual({ $or: [{ status: 'abortada' }, { status: 'concluida', $or: [{ 'periodo.fim': null }, { 'periodo.fim': { $lt: TODAY } }] }] })
  })

  it('período: obrigatório, início a partir de hoje, fim depois do início e início dos envios dentro dele', () => {
    expect(periodIssues({ periodo: { inicio: null, fim: null }, agendaInicio: null }, TODAY)).toEqual(['Defina o período da campanha (data início e data fim).'])
    expect(periodIssues({ periodo: { inicio: '2026-10-10', fim: '2026-10-30' }, agendaInicio: null }, TODAY)).toEqual(['A data início do período não pode ser anterior a hoje.'])
    expect(periodIssues({ periodo: { inicio: '2026-10-20', fim: '2026-10-18' }, agendaInicio: null }, TODAY)).toEqual(['A data fim deve ser igual ou posterior à data início.'])
    expect(periodIssues({ periodo: { inicio: TODAY, fim: TODAY }, agendaInicio: new Date('2026-10-15T12:00:00Z') }, TODAY)).toEqual([])
    expect(periodIssues({ periodo: { inicio: TODAY, fim: '2026-10-20' }, agendaInicio: new Date('2026-10-21T12:00:00Z') }, TODAY)).toEqual(['O início dos envios precisa estar dentro do período da campanha.'])
  })

  it('aviso quando a previsão de término dos envios passa da data fim (dia de Brasília)', () => {
    expect(dispatchEndsAfterPeriod('2026-10-20', '2026-10-21T13:00:00Z')).toBe(true)
    // 21/10 às 01:00 UTC ainda é 20/10 em Brasília.
    expect(dispatchEndsAfterPeriod('2026-10-20', '2026-10-21T01:00:00Z')).toBe(false)
    expect(dispatchEndsAfterPeriod(null, '2026-10-21T13:00:00Z')).toBe(false)
  })

  it('formato do período no card e no resumo', () => {
    expect(formatPeriod({ inicio: '2026-10-15', fim: '2026-11-30' })).toBe('15/10/2026 a 30/11/2026')
    expect(formatPeriod({ inicio: '2026-10-15', fim: null })).toBeNull()
  })
})
