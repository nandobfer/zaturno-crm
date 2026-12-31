import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  clientFindOne: vi.fn(),
  clientUpdateOne: vi.fn(),
  recordAudit: vi.fn(),
  publishBolsao: vi.fn(),
  trialSettings: vi.fn(),
}))

const chain = (value: unknown) => {
  const query = { select: () => query, lean: () => Promise.resolve(value) }
  return query
}

vi.mock('@/lib/db/models/Client', () => ({ Client: { findOne: (...a: unknown[]) => chain(mocks.clientFindOne(...a)), updateOne: mocks.clientUpdateOne } }))
vi.mock('@/lib/db/models/Lead', () => ({ Lead: { find: () => chain([]), updateOne: vi.fn() } }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/features/funnel/services/lead-access', () => ({ publishLeadAssigned: vi.fn(), recordLeadEvent: vi.fn() }))
vi.mock('@/features/clients/services/client-bolsao-events', () => ({ publishClientBolsaoChanged: mocks.publishBolsao }))
vi.mock('@/features/portfolios/services/settings-service', () => ({ getSaleTrialSettings: mocks.trialSettings }))

import { setClientSeller } from '@/features/conversations/services/portfolio-effects'

const COMPANY = 'aaaaaaaaaaaaaaaaaaaaaaaa'
const CLIENT = 'c0000000000000000000000c'
const JOAO = 'd0000000000000000000000d'
const MARIA = 'e0000000000000000000000e'
const actor = { userId: MARIA, authId: 'auth-maria' }

type Update = { $set: Record<string, unknown>; $push?: { carteiraHistorico: Record<string, unknown> } }
const lastUpdate = () => mocks.clientUpdateOne.mock.calls.at(-1)! as [Record<string, unknown>, Update]

beforeEach(() => {
  vi.clearAllMocks()
  mocks.clientUpdateOne.mockResolvedValue({ modifiedCount: 1 })
  mocks.trialSettings.mockResolvedValue({ ativo: true, dias: 15, diasAviso: 3 })
})

describe('setClientSeller — Histórico da carteira (issue #86)', () => {
  it('grava a troca no histórico junto do dono, com o evento na auditoria', async () => {
    mocks.clientFindOne.mockReturnValue({ _id: CLIENT, vendedorId: null, filialId: null, bolsao: { desde: new Date(), motivo: 'nunca_teve_dono', deUserId: null } })
    await expect(setClientSeller(COMPANY, CLIENT, MARIA, actor, 'bolsao')).resolves.toBe(true)
    const [filter, update] = lastUpdate()
    expect(filter).toMatchObject({ companyId: COMPANY, vendedorId: null })
    expect(update.$push!.carteiraHistorico).toMatchObject({ de: null, evento: 'bolsao' })
    expect(String(update.$push!.carteiraHistorico.para)).toBe(MARIA)
    expect(String(update.$push!.carteiraHistorico.porId)).toBe(MARIA)
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'Cliente', acao: 'ATRIBUIR', depois: { vendedorId: MARIA, motivo: 'bolsao', evento: 'bolsao' } }))
  })

  it('devolução: o dono sai, o histórico registra "devolucao" e o cliente entra no Bolsão', async () => {
    mocks.clientFindOne.mockReturnValue({ _id: CLIENT, vendedorId: JOAO, filialId: null, bolsao: null })
    await setClientSeller(COMPANY, CLIENT, null, { userId: JOAO }, 'devolucao')
    const [, update] = lastUpdate()
    expect(update.$set.vendedorId).toBeNull()
    expect(update.$set.bolsao).toMatchObject({ motivo: 'devolvido' })
    expect(update.$push!.carteiraHistorico).toMatchObject({ para: null, evento: 'devolucao' })
    expect(String(update.$push!.carteiraHistorico.de)).toBe(JOAO)
    expect(mocks.publishBolsao).toHaveBeenCalledTimes(1)
  })


  it('somenteSemVendedor: preenche a carteira vazia e nunca troca quem foi atribuído no meio do caminho', async () => {
    mocks.clientFindOne.mockReturnValue({ _id: CLIENT, vendedorId: JOAO, filialId: null, bolsao: null })
    await expect(setClientSeller(COMPANY, CLIENT, MARIA, actor, 'vinculo', { somenteSemVendedor: true })).resolves.toBe(false)
    expect(mocks.clientUpdateOne).not.toHaveBeenCalled()
    mocks.clientFindOne.mockReturnValue({ _id: CLIENT, vendedorId: null, filialId: null, bolsao: null })
    await expect(setClientSeller(COMPANY, CLIENT, MARIA, actor, 'vinculo', { somenteSemVendedor: true })).resolves.toBe(true)
    expect(lastUpdate()[0]).toMatchObject({ vendedorId: null })
  })

  it('mesmo dono: nada é gravado', async () => {
    mocks.clientFindOne.mockReturnValue({ _id: CLIENT, vendedorId: MARIA, filialId: null, bolsao: null })
    await expect(setClientSeller(COMPANY, CLIENT, MARIA, actor, 'venda')).resolves.toBe(false)
    expect(mocks.clientUpdateOne).not.toHaveBeenCalled()
    expect(mocks.recordAudit).not.toHaveBeenCalled()
  })

  it('outra gravação trocou o dono no meio do caminho: nada é auditado nem publicado', async () => {
    mocks.clientFindOne.mockReturnValue({ _id: CLIENT, vendedorId: null, filialId: null, bolsao: null })
    mocks.clientUpdateOne.mockResolvedValue({ modifiedCount: 0 })
    await expect(setClientSeller(COMPANY, CLIENT, MARIA, actor, 'venda')).resolves.toBe(false)
    expect(mocks.recordAudit).not.toHaveBeenCalled()
    expect(mocks.publishBolsao).not.toHaveBeenCalled()
  })
})

describe('setClientSeller — Prazo para vender cliente do Bolsão (issue #245)', () => {
  const NOW = new Date('2026-11-09T15:00:00.000Z')
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(NOW)
  })
  afterEach(() => vi.useRealTimers())

  it.each(['bolsao', 'atribuicao', 'pedido'])('saída do Bolsão (%s): o cliente entra em teste com o prazo vigente', async (motivo) => {
    mocks.clientFindOne.mockReturnValue({ _id: CLIENT, vendedorId: null, filialId: null, bolsao: { desde: NOW, motivo: 'nunca_teve_dono', deUserId: null } })
    await setClientSeller(COMPANY, CLIENT, MARIA, actor, motivo)
    const teste = lastUpdate()[1].$set.carteiraTeste as { ate: Date; dias: number; diasAviso: number; avisadoEm: Date | null }
    expect(teste).toMatchObject({ dias: 15, diasAviso: 3, avisadoEm: null })
    // Volta no início do dia 24/11 (Brasília): 15 dias depois de 09/11.
    expect(teste.ate.toISOString()).toBe('2026-11-24T03:00:00.000Z')
  })

  it.each(['transferencia', 'importacao', 'cadastro', 'edicao', 'vinculo', 'venda'])('%s não coloca o cliente em teste', async (motivo) => {
    mocks.clientFindOne.mockReturnValue({ _id: CLIENT, vendedorId: null, filialId: null, bolsao: null })
    await setClientSeller(COMPANY, CLIENT, MARIA, actor, motivo)
    expect(lastUpdate()[1].$set.carteiraTeste).toBeNull()
  })

  it('cliente que já tinha dono (transferência entre vendedoras) não entra em teste e o teste anterior termina', async () => {
    mocks.clientFindOne.mockReturnValue({ _id: CLIENT, vendedorId: JOAO, filialId: null, bolsao: null })
    await setClientSeller(COMPANY, CLIENT, MARIA, actor, 'pedido')
    expect(lastUpdate()[1].$set.carteiraTeste).toBeNull()
    expect(mocks.trialSettings).not.toHaveBeenCalled()
  })

  it('regra desligada: ninguém novo entra em teste', async () => {
    mocks.trialSettings.mockResolvedValue({ ativo: false, dias: 15, diasAviso: 3 })
    mocks.clientFindOne.mockReturnValue({ _id: CLIENT, vendedorId: null, filialId: null, bolsao: null })
    await setClientSeller(COMPANY, CLIENT, MARIA, actor, 'bolsao')
    expect(lastUpdate()[1].$set.carteiraTeste).toBeNull()
  })

  it('volta sem venda: Bolsão "sem_venda" com os dias e o histórico com os dias', async () => {
    mocks.clientFindOne.mockReturnValue({ _id: CLIENT, vendedorId: MARIA, filialId: null, bolsao: null })
    await setClientSeller(COMPANY, CLIENT, null, { userId: 'system' }, 'sem_venda', { dias: 15 })
    const [, update] = lastUpdate()
    expect(update.$set.bolsao).toMatchObject({ motivo: 'sem_venda', dias: 15 })
    expect(update.$push!.carteiraHistorico).toMatchObject({ para: null, evento: 'sem_venda', dias: 15 })
  })
})
