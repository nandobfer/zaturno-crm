import { describe, expect, it } from 'vitest'
import { DEFAULT_CAMPAIGN, type CampaignInput } from '@/features/campaigns/schemas'
import { applyChange, changedKeys, changeIssues, changeLines, changeOf, fieldLocker, periodEndIssue, wizardEditMode, type ChangeNames } from '@/features/campaigns/utils/campaign-change'
import { campaignEditMode, checkChangeAction, editBlockedReason } from '@/features/campaigns/utils/lifecycle'
import { situationFilter } from '@/features/campaigns/utils/campaign-situation'
import { campaignIssues } from '@/features/campaigns/utils/wizard-issues'

/** Alteração de campanha em andamento (#293): regras puras. */

const TODAY = '2026-11-13'
const OFFER = 'f0000000000000000000000f'
const SELLER = 'b2b2b2b2b2b2b2b2b2b2b2b2'
const GOAL = 'a1a1a1a1a1a1a1a1a1a1a1a1'
const approved: CampaignInput = {
  ...DEFAULT_CAMPAIGN,
  nome: 'Safra',
  oferta: { modo: 'oferta', productIds: [] },
  offerId: OFFER,
  periodo: { inicio: '2026-11-01', fim: '2026-11-30' },
  agenda: { inicio: new Date('2026-11-03T11:30:00Z'), janela: { de: '08:30', ate: '17:30' }, porMinuto: 8 },
}
const names: ChangeNames = {
  offers: new Map([[OFFER, 'Safra 2026']]),
  products: new Map(),
  users: new Map([[SELLER, 'Carla']]),
  goals: new Map([[GOAL, { nome: 'Faturamento', tipoValor: 'moeda' }]]),
}

describe('campos liberados e travas', () => {
  it('na alteração só os campos da issue ficam liberados; na Ativa janela e velocidade também travam', () => {
    const sending = fieldLocker('alteracao', 'em_disparo')
    for (const field of ['nome', 'objetivo', 'regras', 'metas', 'oferta', 'offerId', 'periodo.fim', 'agenda.janela', 'agenda.porMinuto', 'alocacao.modo', 'alocacao.reservaHoras']) expect(sending(field)).toBe(false)
    for (const field of ['segmento', 'segmento.filiais', 'template', 'periodo.inicio', 'agenda.inicio']) expect(sending(field)).toBe(true)
    const active = fieldLocker('alteracao', 'ativa')
    expect(active('agenda.janela')).toBe(true)
    expect(active('agenda.porMinuto')).toBe(true)
    expect(active('periodo.fim')).toBe(false)
    expect(fieldLocker('completo', 'rascunho')('template')).toBe(false)
    expect(fieldLocker('leitura', 'rascunho')('nome')).toBe(true)
  })

  it('modo da campanha: em aprovação só quem submeteu; em andamento, alteração sem outra pendente', () => {
    const base = { userId: 'u1', submetidaPor: 'u1', alteracaoPendente: false }
    expect(campaignEditMode({ ...base, status: 'rascunho' })).toBe('completo')
    expect(campaignEditMode({ ...base, status: 'aguardando_aprovacao' })).toBe('completo')
    expect(campaignEditMode({ ...base, status: 'aguardando_aprovacao', submetidaPor: 'u2' })).toBe('leitura')
    for (const status of ['em_disparo', 'pausada', 'ativa'] as const) expect(campaignEditMode({ ...base, status })).toBe('alteracao')
    expect(campaignEditMode({ ...base, status: 'em_disparo', alteracaoPendente: true })).toBe('leitura')
    expect(editBlockedReason({ ...base, status: 'em_disparo', alteracaoPendente: true })).toBe('Esta campanha tem uma alteração aguardando aprovação.')
    for (const status of ['concluida', 'abortada'] as const) expect(campaignEditMode({ ...base, status })).toBe('leitura')
  })

  it('no assistente, em aprovação e em andamento a edição só começa pelo Editar e exige as permissões', () => {
    const can = () => true
    const inProgress = { modoEdicao: 'alteracao' as const, podeEditar: false, status: 'em_disparo' as const }
    expect(wizardEditMode(inProgress, false, can)).toBe('leitura')
    expect(wizardEditMode(inProgress, true, can)).toBe('alteracao')
    expect(wizardEditMode(inProgress, true, (key) => key !== 'campaigns.submit')).toBe('leitura')
    expect(wizardEditMode({ modoEdicao: 'completo', podeEditar: true, status: 'aguardando_aprovacao' }, false, can)).toBe('leitura')
    expect(wizardEditMode({ modoEdicao: 'completo', podeEditar: true, status: 'aguardando_aprovacao' }, true, can)).toBe('completo')
    expect(wizardEditMode({ modoEdicao: 'completo', podeEditar: true, status: 'rascunho' }, false, can)).toBe('completo')
    expect(wizardEditMode(null, false, () => false)).toBe('leitura')
  })
})

describe('o que mudou', () => {
  it('compara só o que vale no modo escolhido e mostra antes → depois com os nomes', () => {
    const before = changeOf(approved)
    expect(changedKeys(before, changeOf({ ...approved, oferta: { modo: 'oferta', productIds: ['x'] } }))).toEqual([])
    const after = changeOf({
      ...approved,
      oferta: { modo: 'nenhuma', productIds: [] },
      periodo: { inicio: '2026-11-01', fim: '2026-12-15' },
      metas: [{ goalTypeId: GOAL, valor: 150000 }],
      alocacao: { modo: 'manual', vendedores: [SELLER], reservaHoras: 48 },
    })
    expect(changeLines(before, after, names)).toEqual([
      { campo: 'Metas', antes: '(vazio)', depois: 'Faturamento R$ 150.000,00' },
      { campo: 'Oferta', antes: 'Safra 2026', depois: 'Sem oferta' },
      { campo: 'Data fim', antes: '30/11/2026', depois: '15/12/2026' },
      { campo: 'Responsáveis pelas respostas', antes: 'Por filial (vendedor do cliente)', depois: 'Manual: Carla' },
      { campo: 'Tempo de reserva da conversa', antes: '24 h', depois: '48 h' },
    ])
  })

  it('a campanha como vai ficar mantém o que é travado (início, segmento, template)', () => {
    const result = applyChange(approved, changeOf({ ...approved, periodo: { inicio: '2026-11-20', fim: '2026-12-15' }, agenda: { ...approved.agenda, porMinuto: 12 } }))
    expect(result.periodo).toEqual({ inicio: '2026-11-01', fim: '2026-12-15' })
    expect(result.agenda.inicio).toEqual(approved.agenda.inicio)
    expect(result.agenda.porMinuto).toBe(12)
    expect(result.segmento).toBe(approved.segmento)
  })
})

describe('pendências da alteração', () => {
  it('a data fim vale a partir de hoje; as regras do início não valem mais', () => {
    expect(periodEndIssue('2026-11-12', '2026-11-01', TODAY)).toBe('A data fim não pode ser anterior a hoje.')
    expect(periodEndIssue('2026-11-13', '2026-11-01', TODAY)).toBeNull()
    const issues = changeIssues(campaignIssues(approved, undefined, TODAY), approved, 'em_disparo', TODAY)
    expect(issues.map((issue) => issue.message)).not.toContain('A data início do período não pode ser anterior a hoje.')
    const ended = { ...approved, periodo: { inicio: '2026-11-01', fim: '2026-11-10' } }
    expect(changeIssues(campaignIssues(ended, undefined, TODAY), ended, 'em_disparo', TODAY).map((issue) => issue.message)).toContain('A data fim não pode ser anterior a hoje.')
  })
})

describe('ações da alteração', () => {
  const ctx = { status: 'em_disparo' as const, userId: 'u1', submetidaPor: null, alteracaoPendente: true, enviadaPor: 'u2' }
  it('mesmas regras da aprovação: observação ao devolver, justificativa na autoaprovação, retirar só quem enviou', () => {
    expect(checkChangeAction('submit', ctx)).toMatchObject({ ok: false, code: 'CHANGE_PENDING' })
    expect(checkChangeAction('submit', { ...ctx, alteracaoPendente: false, enviadaPor: null })).toEqual({ ok: true })
    expect(checkChangeAction('return', { ...ctx, observacao: 'ok' })).toMatchObject({ ok: false, code: 'OBSERVATION_REQUIRED' })
    expect(checkChangeAction('withdraw', ctx)).toMatchObject({ ok: false, status: 403 })
    expect(checkChangeAction('withdraw', { ...ctx, userId: 'u2' })).toEqual({ ok: true })
    expect(checkChangeAction('approve', ctx)).toEqual({ ok: true })
    expect(checkChangeAction('approve', { ...ctx, userId: 'u2' })).toMatchObject({ ok: false, code: 'JUSTIFICATION_REQUIRED' })
    expect(checkChangeAction('approve', { ...ctx, userId: 'u2', justificativa: 'Gerente de férias hoje' })).toEqual({ ok: true, autoaprovacao: true })
    expect(checkChangeAction('approve', { ...ctx, status: 'concluida' })).toMatchObject({ ok: false, code: 'INVALID_STATUS' })
  })

  it('filtro da lista "Alteração aguardando aprovação": só campanhas em andamento com alteração pendente', () => {
    expect(situationFilter(['alteracao_pendente'], TODAY)).toEqual({
      $or: [{ alteracaoPendente: { $ne: null }, $or: [{ status: { $in: ['em_disparo', 'pausada'] } }, { status: 'concluida', 'periodo.fim': { $gte: TODAY } }] }],
    })
  })
})
