import { describe, expect, it } from 'vitest'
import { campaignSubtitle, type CampaignSubtitleInput } from '@/features/campaigns/utils/campaign-subtitle'

const base = (over: Partial<CampaignSubtitleInput> = {}, disparo: Partial<CampaignSubtitleInput['disparo']> = {}): CampaignSubtitleInput => ({
  status: 'rascunho',
  agendaInicio: null,
  periodo: { inicio: '2026-10-01', fim: '2026-10-05' },
  historico: [],
  ...over,
  disparo: { iniciadoEm: null, concluidoEm: null, ...disparo },
})

describe('subtítulo do detalhe da campanha por status', () => {
  it('nova campanha e rascunho mantêm os textos atuais', () => {
    expect(campaignSubtitle(null)).toBe('Monte a campanha em 5 etapas e envie para aprovação.')
    expect(campaignSubtitle(base())).toBe('Revise as etapas, salve o rascunho e submeta para aprovação.')
  })

  it('aguardando aprovação usa o último envio para aprovação', () => {
    const historico = [
      { acao: 'submeter', em: '2026-10-01T15:00:00Z' },
      { acao: 'devolver', em: '2026-10-02T15:00:00Z' },
      { acao: 'submeter', em: '2026-10-03T15:00:00Z' },
    ]
    expect(campaignSubtitle(base({ status: 'aguardando_aprovacao', historico }))).toBe('Enviada para aprovação em 03/10/2026.')
  })

  it('agendada, em envio, ativa, pausada e abortada', () => {
    expect(campaignSubtitle(base({ status: 'agendada', agendaInicio: '2026-10-13T11:30:00Z' }))).toBe('Disparo agendado para 13/10/2026.')
    expect(campaignSubtitle(base({ status: 'em_disparo' }, { iniciadoEm: '2026-10-13T11:30:00Z' }))).toBe('Disparo iniciado em 13/10/2026.')
    expect(campaignSubtitle(base({ status: 'ativa' }, { iniciadoEm: '2026-10-13T11:30:00Z' }))).toBe('Disparo iniciado em 13/10/2026.')
    expect(campaignSubtitle(base({ status: 'pausada' }))).toBe('Disparo pausado.')
    expect(campaignSubtitle(base({ status: 'abortada' }, { concluidoEm: '2026-10-15T12:00:00Z' }))).toBe('Campanha abortada em 15/10/2026.')
  })

  it('encerrada usa a data mais tardia entre a data fim e a conclusão dos envios (dia de Brasília)', () => {
    expect(campaignSubtitle(base({ status: 'concluida', periodo: { inicio: '2026-09-20', fim: '2026-10-07' } }, { concluidoEm: '2026-10-02T12:00:00Z' }))).toBe('Campanha encerrada em 07/10/2026.')
    expect(campaignSubtitle(base({ status: 'concluida', periodo: { inicio: '2026-09-20', fim: '2026-10-07' } }, { concluidoEm: '2026-10-09T01:00:00Z' }))).toBe('Campanha encerrada em 08/10/2026.')
    expect(campaignSubtitle(base({ status: 'concluida', periodo: { inicio: null, fim: null } }, { concluidoEm: '2026-10-02T12:00:00Z' }))).toBe('Campanha encerrada em 02/10/2026.')
  })
})
