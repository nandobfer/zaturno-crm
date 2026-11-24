import { describe, expect, it } from 'vitest'
import { DEFAULT_CAMPAIGN } from '@/features/campaigns/schemas'
import { campaignIssues, issueFor, stepStatuses } from '@/features/campaigns/utils/wizard-issues'
import { campaignReservationHours } from '@/features/campaigns/utils/reservation'

const TODAY = '2026-10-21'
const STEPS = [{ id: 'segmento' }, { id: 'oferta' }, { id: 'whatsapp' }, { id: 'agenda' }, { id: 'confirmar' }]

const complete = {
  ...DEFAULT_CAMPAIGN,
  nome: 'Safra 2026',
  whatsappNumberId: 'd0d0d0d0d0d0d0d0d0d0d0d0', // ZC-37: envio exige o número da campanha
  oferta: { modo: 'nenhuma' as const, productIds: [] },
  template: { templateId: 'tpl-2', nome: 'boas_vindas', idioma: 'pt_BR', categoria: 'MARKETING' as const, variaveis: {}, midiaCabecalho: null },
  periodo: { inicio: '2026-10-22', fim: '2026-10-31' },
  agenda: { ...DEFAULT_CAMPAIGN.agenda, inicio: '2026-10-23' as unknown as Date },
}

describe('pendências do assistente de campanha', () => {
  it('campanha vazia: nome, oferta, template, período e início, com uma linha por item na etapa certa', () => {
    const issues = campaignIssues(DEFAULT_CAMPAIGN, undefined, TODAY)
    expect(new Set(issues.map((issue) => issue.step))).toEqual(new Set(['segmento', 'oferta', 'whatsapp', 'agenda']))
    const lines = issues.map((issue) => issue.line).filter(Boolean)
    expect(lines).toContain('Informe o nome da campanha (etapa Segmento)')
    expect(lines).toContain('Escolha o template (etapa WhatsApp)')
    expect(issueFor(issues, 'nome')).toBe('Informe ao menos 3 caracteres')
    expect(issueFor(issues, 'agenda.inicio')).toBe('Escolha a data de início dos envios.')
    expect(issueFor(issues, 'periodo')).toBe('Defina o período da campanha (data início e data fim).')
  })

  it('tudo preenchido e "Sem oferta": nenhuma pendência', () => {
    expect(campaignIssues(complete, undefined, TODAY)).toEqual([])
  })

  it('template fora da lista aprovada vira pendência própria do WhatsApp', () => {
    const issues = campaignIssues(complete, [], TODAY)
    expect(issues.map((issue) => issue.line)).toEqual(['Escolha outro template: o atual não está mais aprovado (etapa WhatsApp)'])
  })

  it('erro do schema no template junto da pendência própria: uma linha só, a mais específica', () => {
    const values = { ...complete, template: { ...complete.template, templateId: '' } }
    const whatsapp = campaignIssues(values, [], TODAY).filter((issue) => issue.step === 'whatsapp')
    expect(whatsapp.length).toBeGreaterThan(1)
    expect(whatsapp.map((issue) => issue.line).filter(Boolean)).toEqual(['Escolha outro template: o atual não está mais aprovado (etapa WhatsApp)'])
  })
})

describe('tempo de reserva da conversa (issue #245)', () => {
  it('padrão de 24 horas; fora de 1 a 72 ou fracionado vira pendência própria na etapa Agenda', () => {
    expect(DEFAULT_CAMPAIGN.alocacao.reservaHoras).toBe(24)
    for (const reservaHoras of [0, 73, 1.5, Number.NaN]) {
      const issues = campaignIssues({ ...complete, alocacao: { ...complete.alocacao, reservaHoras } }, undefined, TODAY)
      expect(issueFor(issues, 'alocacao.reservaHoras')).toBe('Informe entre 1 e 72 horas.')
      expect(issues.map((issue) => issue.line)).toEqual(['Informe o tempo de reserva da conversa entre 1 e 72 horas (etapa Agenda)'])
    }
    for (const reservaHoras of [1, 72]) expect(campaignIssues({ ...complete, alocacao: { ...complete.alocacao, reservaHoras } }, undefined, TODAY)).toEqual([])
  })

  it('campanha gravada sem o campo usa 24 horas', () => {
    expect(campaignReservationHours({ alocacao: { reservaHoras: null } })).toBe(24)
    expect(campaignReservationHours({})).toBe(24)
    expect(campaignReservationHours({ alocacao: { reservaHoras: 8 } })).toBe(8)
  })
})


describe('estado de cada etapa no stepper', () => {
  const counts = [1, 2, 0, 1, 0]

  it('não visitada e atual na primeira visita ficam neutras; deixada com pendência alerta; completa ✓; Confirmar sempre neutra', () => {
    const statuses = stepStatuses({ steps: STEPS, current: 1, opened: new Set(['segmento', 'oferta']), left: new Set(['segmento']), counts, neutral: ['confirmar'] })
    expect(statuses).toEqual(['pending', 'todo', 'todo', 'todo', 'todo'])
  })

  it('etapa aberta e sem pendência fica concluída mesmo sendo a atual; preencher troca alerta por ✓', () => {
    const opened = new Set(['segmento', 'oferta', 'whatsapp'])
    const left = new Set(['segmento', 'oferta'])
    expect(stepStatuses({ steps: STEPS, current: 2, opened, left, counts, neutral: ['confirmar'] })).toEqual(['pending', 'pending', 'done', 'todo', 'todo'])
    expect(stepStatuses({ steps: STEPS, current: 2, opened, left, counts: [0, 2, 0, 1, 0], neutral: ['confirmar'] })[0]).toBe('done')
  })
})
