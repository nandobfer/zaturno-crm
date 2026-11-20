import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Types } from 'mongoose'

const mocks = vi.hoisted(() => ({
  clientFind: vi.fn(),
  clientUpdateOne: vi.fn(),
  setClientSeller: vi.fn(),
  reassignOpenLeads: vi.fn(),
  releaseConversations: vi.fn(),
  notifyReturnWarning: vi.fn(),
  publishPortfoliosChanged: vi.fn(),
  coverages: vi.fn(),
  managers: vi.fn(),
}))

const chain = (value: () => unknown) => {
  const query = { select: () => query, limit: () => query, lean: () => Promise.resolve(value()) }
  return query
}

vi.mock('@/lib/db/models/Client', () => ({ Client: { find: (...a: unknown[]) => chain(() => mocks.clientFind(...a)), updateOne: mocks.clientUpdateOne } }))
vi.mock('@/features/conversations/services/portfolio-effects', () => ({ setClientSeller: mocks.setClientSeller, reassignOpenLeads: mocks.reassignOpenLeads, SYSTEM_ACTOR: { userId: 'system' } }))
vi.mock('@/features/portfolios/services/release-conversations', () => ({ releaseConversations: mocks.releaseConversations }))
vi.mock('@/features/portfolios/services/events', () => ({ notifyReturnWarning: mocks.notifyReturnWarning, publishPortfoliosChanged: mocks.publishPortfoliosChanged }))
vi.mock('@/features/portfolios/services/portfolio-badges', () => ({ activeCoveragesByTitular: mocks.coverages }))
vi.mock('@/features/portfolios/services/portfolios-access', () => ({ branchManagers: mocks.managers }))

import { newSaleTrial, saleTrialBadgeLabel, saleTrialDaysLeft, saleTrialWarningFrom, saleTrialWarningText, startsSaleTrial } from '@/features/portfolios/utils/sale-trial'
import { saleTrialSettingsSchema } from '@/features/portfolios/schemas'
import { SALE_TRIAL_DEFAULTS } from '@/features/portfolios/constants'
import { clientBolsaoReasonLabel } from '@/features/clients/utils/client-bolsao'
import { portfolioEventLabel } from '@/features/clients/utils/client-portfolio-history'
import { runSaleTrials } from '@/features/portfolios/services/sale-trial-job'

const NOW = new Date('2026-11-09T15:00:00.000Z')
const COMPANY = new Types.ObjectId('aaaaaaaaaaaaaaaaaaaaaaaa')
const MARIA = new Types.ObjectId('e0000000000000000000000e')
const GERENTE = 'f0000000000000000000000f'

describe('Prazo para vender cliente do Bolsão (issue #245) — regras', () => {
  it('padrão: ligado, 15 dias para vender e aviso 3 dias antes', () => {
    expect(SALE_TRIAL_DEFAULTS).toEqual({ ativo: true, dias: 15, diasAviso: 3 })
  })

  it('só a saída do Bolsão para uma vendedora, com a regra ligada, abre o prazo', () => {
    const settings = SALE_TRIAL_DEFAULTS
    expect(startsSaleTrial({ before: null, after: 'maria', motivo: 'bolsao', settings })).toBe(true)
    expect(startsSaleTrial({ before: null, after: 'maria', motivo: 'atribuicao', settings })).toBe(true)
    expect(startsSaleTrial({ before: 'joao', after: 'maria', motivo: 'atribuicao', settings })).toBe(false)
    expect(startsSaleTrial({ before: null, after: 'maria', motivo: 'importacao', settings })).toBe(false)
    expect(startsSaleTrial({ before: null, after: 'maria', motivo: 'venda', settings })).toBe(false)
    expect(startsSaleTrial({ before: null, after: 'maria', motivo: 'bolsao', settings: { ...settings, ativo: false } })).toBe(false)
  })

  it('o prazo vence no início do dia (Brasília) de hoje + dias; o aviso começa dias de aviso antes', () => {
    const trial = newSaleTrial(SALE_TRIAL_DEFAULTS, NOW)
    expect(trial.ate.toISOString()).toBe('2026-11-24T03:00:00.000Z')
    expect(saleTrialDaysLeft(trial.ate, NOW)).toBe(15)
    expect(saleTrialWarningFrom(trial).toISOString()).toBe('2026-11-21T03:00:00.000Z')
    expect(saleTrialDaysLeft(trial.ate, new Date('2026-11-21T12:00:00.000Z'))).toBe(3)
  })

  it('textos do selo, do aviso, do motivo do Bolsão e do histórico', () => {
    expect(saleTrialBadgeLabel(12)).toBe('Sem venda: volta ao Bolsão em 12 dias')
    expect(saleTrialBadgeLabel(1)).toBe('Sem venda: volta ao Bolsão em 1 dia')
    expect(saleTrialBadgeLabel(0)).toBe('Sem venda: volta ao Bolsão hoje')
    expect(saleTrialWarningText('Agro Toledo', 3)).toBe('Agro Toledo volta ao Bolsão em 3 dias se não houver venda')
    expect(clientBolsaoReasonLabel('sem_venda', 'Maria', 15)).toBe('Voltou de Maria sem venda em 15 dias')
    expect(portfolioEventLabel('sem_venda', null, 15)).toBe('Voltou ao Bolsão sem venda em 15 dias')
  })

  it('configuração: dias de aviso menores que os dias para vender, inteiros e ao menos 1', () => {
    expect(saleTrialSettingsSchema.safeParse({ ativo: true, dias: 15, diasAviso: 3 }).success).toBe(true)
    const invalid = saleTrialSettingsSchema.safeParse({ ativo: true, dias: 3, diasAviso: 3 })
    expect(invalid.success).toBe(false)
    expect(invalid.error?.issues[0]?.message).toBe('Os dias de aviso devem ser menores que os dias para vender')
    expect(saleTrialSettingsSchema.safeParse({ ativo: true, dias: 0, diasAviso: 1 }).success).toBe(false)
    expect(saleTrialSettingsSchema.safeParse({ ativo: true, dias: 15.5, diasAviso: 3 }).success).toBe(false)
  })
})

describe('Prazo para vender cliente do Bolsão (issue #245) — rotina', () => {
  const client = (over: Record<string, unknown>) => ({ _id: new Types.ObjectId(), razaoSocial: 'Agro Toledo', nomeFantasia: null, filialId: null, vendedorId: MARIA, ...over })

  beforeEach(() => {
    vi.clearAllMocks()
    mocks.coverages.mockResolvedValue(new Map())
    mocks.managers.mockResolvedValue([GERENTE])
    mocks.setClientSeller.mockResolvedValue(true)
    mocks.clientUpdateOne.mockResolvedValue({ modifiedCount: 1 })
  })

  it('prazo vencido sem venda: volta ao Bolsão com os dias, lead sem responsável e conversas da ex-dona liberadas', async () => {
    const expired = client({ carteiraTeste: { ate: new Date('2026-11-09T03:00:00.000Z'), dias: 15, diasAviso: 3 } })
    mocks.clientFind.mockReturnValueOnce([expired]).mockReturnValue([])
    const result = await runSaleTrials(COMPANY, NOW, Date.now() + 10_000)
    expect(result.returned).toBe(1)
    expect(mocks.clientFind.mock.calls[0]![0]).toMatchObject({ companyId: COMPANY, 'carteiraTeste.ate': { $lte: NOW } })
    expect(mocks.setClientSeller).toHaveBeenCalledWith(String(COMPANY), expired._id, null, { userId: 'system' }, 'sem_venda', { dias: 15 })
    expect(mocks.reassignOpenLeads).toHaveBeenCalledWith(String(COMPANY), { clientId: expired._id, contactId: null }, null, { userId: 'system' })
    expect(mocks.releaseConversations).toHaveBeenCalledWith(COMPANY, expired._id, 'sem_venda', [String(MARIA)])
    expect(mocks.publishPortfoliosChanged).toHaveBeenCalledWith(String(COMPANY), null, 'devolucao')
  })

  it('na janela de aviso: avisa a dona e o gerente da filial uma vez ("sem_venda")', async () => {
    const warning = client({ carteiraTeste: { ate: new Date('2026-11-12T03:00:00.000Z'), dias: 15, diasAviso: 3 } })
    mocks.clientFind.mockReturnValueOnce([]).mockReturnValueOnce([warning]).mockReturnValue([])
    const result = await runSaleTrials(COMPANY, NOW, Date.now() + 10_000)
    expect(result.warned).toBe(1)
    expect(mocks.clientUpdateOne.mock.calls[0]![0]).toMatchObject({ _id: warning._id, 'carteiraTeste.avisadoEm': null })
    expect(mocks.notifyReturnWarning).toHaveBeenCalledWith(String(COMPANY), String(MARIA), { total: 1, clienteNome: 'Agro Toledo', dias: 3, motivo: 'sem_venda' })
    expect(mocks.notifyReturnWarning).toHaveBeenCalledWith(String(COMPANY), GERENTE, expect.objectContaining({ motivo: 'sem_venda' }))
  })

  it('antes da janela de aviso: ninguém é avisado', async () => {
    const early = client({ carteiraTeste: { ate: new Date('2026-11-24T03:00:00.000Z'), dias: 15, diasAviso: 3 } })
    mocks.clientFind.mockReturnValueOnce([]).mockReturnValueOnce([early]).mockReturnValue([])
    const result = await runSaleTrials(COMPANY, NOW, Date.now() + 10_000)
    expect(result.warned).toBe(0)
    expect(mocks.clientUpdateOne).not.toHaveBeenCalled()
    expect(mocks.notifyReturnWarning).not.toHaveBeenCalled()
  })

  it('outra gravação trocou o dono no meio do caminho: nada é liberado', async () => {
    mocks.setClientSeller.mockResolvedValue(false)
    mocks.clientFind.mockReturnValueOnce([client({ carteiraTeste: { ate: new Date('2026-11-01T03:00:00.000Z'), dias: 15, diasAviso: 3 } })]).mockReturnValue([])
    const result = await runSaleTrials(COMPANY, NOW, Date.now() + 10_000)
    expect(result.returned).toBe(0)
    expect(mocks.reassignOpenLeads).not.toHaveBeenCalled()
    expect(mocks.releaseConversations).not.toHaveBeenCalled()
  })
})
