import { describe, expect, it } from 'vitest'
import { Types } from 'mongoose'
import { matchesFilter } from '../../helpers/mongo-filter'
import { contactReference, daysUntilReturn, returnBadgeDays, returnBadgeLabel, returnFilter, returnWarningText, warningFilter } from '@/features/portfolios/utils/return-rule'
import { coverageBadgeLabel, coverageSituation, periodsOverlap } from '@/features/portfolios/utils/coverage'
import { mergeTransferResults, transferHeadline, transferLeftOutText, transferSummary } from '@/features/portfolios/utils/transfer-summary'
import { coverageInputSchema, requestMoreSchema, returnSettingsSchema } from '@/features/portfolios/schemas'
import { requestStatusLabel, RETURN_DEFAULTS } from '@/features/portfolios/constants'
import { baselineContact, warningWindowStart } from '@/features/portfolios/services/return-job'

const NOW = new Date('2026-10-26T15:00:00Z')
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000)

describe('Devolução ao Bolsão (issue #88)', () => {
  it('padrão: ligada, 90 dias sem contato e aviso 15 dias antes', () => {
    expect(RETURN_DEFAULTS).toEqual({ ativa: true, diasSemContato: 90, diasAviso: 15 })
  })

  it('o contato é o mais recente entre o contato da carteira e a última compra', () => {
    expect(contactReference(daysAgo(10), daysAgo(40))).toEqual(daysAgo(10))
    expect(contactReference(daysAgo(40), daysAgo(10))).toEqual(daysAgo(10))
    expect(contactReference(null, daysAgo(5))).toEqual(daysAgo(5))
    expect(contactReference(null, null)).toBeNull()
  })

  it('critério 3: cliente sem contato há 75 dias, com o padrão, mostra "Volta ao Bolsão em 15 dias"', () => {
    const reference = daysAgo(75)
    expect(daysUntilReturn(reference, RETURN_DEFAULTS, NOW)).toBe(15)
    expect(returnBadgeDays(reference, RETURN_DEFAULTS, NOW)).toBe(15)
    expect(returnBadgeLabel(15)).toBe('Volta ao Bolsão em 15 dias')
    expect(returnWarningText('Agro Toledo', 15)).toBe('Agro Toledo volta ao Bolsão em 15 dias sem contato')
  })

  it('fora da janela de aviso não há selo; desligada, nada vale', () => {
    expect(returnBadgeDays(daysAgo(60), RETURN_DEFAULTS, NOW)).toBeNull()
    expect(returnBadgeDays(daysAgo(80), { ...RETURN_DEFAULTS, ativa: false }, NOW)).toBeNull()
    expect(warningFilter({ ...RETURN_DEFAULTS, ativa: false }, NOW)).toBeNull()
  })

  it('filtros: 75 dias entra no aviso e não volta; 90 dias volta; compra recente zera a contagem', () => {
    const warning = warningFilter(RETURN_DEFAULTS, NOW)!
    const back = returnFilter(RETURN_DEFAULTS, NOW)!
    const client = (contato: Date, compra: Date | null = null) => ({ _id: new Types.ObjectId(), carteiraContatoEm: contato, ultimaCompraEm: compra })
    expect(matchesFilter(client(daysAgo(75)), warning)).toBe(true)
    expect(matchesFilter(client(daysAgo(75)), back)).toBe(false)
    expect(matchesFilter(client(daysAgo(74)), warning)).toBe(false)
    expect(matchesFilter(client(daysAgo(90)), back)).toBe(true)
    expect(matchesFilter(client(daysAgo(120), daysAgo(3)), back)).toBe(false)
  })

  it('os dias de aviso devem ser menores que os dias sem contato', () => {
    expect(returnSettingsSchema.safeParse({ ativa: true, diasSemContato: 90, diasAviso: 15 }).success).toBe(true)
    const invalid = returnSettingsSchema.safeParse({ ativa: true, diasSemContato: 30, diasAviso: 30 })
    expect(invalid.success).toBe(false)
    expect(invalid.error?.issues[0]?.message).toBe('Os dias de aviso devem ser menores que os dias sem contato')
  })

  it('referência inicial: último contato real, compra ou entrada na carteira atual; sem nada, a ativação', () => {
    const vendedorId = 'a00000000000000000000000'
    const floor = warningWindowStart(RETURN_DEFAULTS, NOW)
    const historico = [{ para: new Types.ObjectId(vendedorId), em: daysAgo(20) }]
    expect(baselineContact({ vendedorId, ultimaMensagemEm: daysAgo(10), historico, now: NOW, floor })).toEqual(daysAgo(10))
    expect(baselineContact({ vendedorId, ultimaTarefaEm: daysAgo(30), historico, now: NOW, floor })).toEqual(daysAgo(20))
    expect(baselineContact({ vendedorId, ultimaCompraEm: daysAgo(50), now: NOW, floor })).toEqual(daysAgo(50))
    expect(baselineContact({ vendedorId, now: NOW, floor })).toEqual(NOW)
  })

  it('regressão: histórico antigo na ativação entra no aviso de 15 dias e não volta ao Bolsão sem aviso', () => {
    const vendedorId = 'a00000000000000000000000'
    const floor = warningWindowStart(RETURN_DEFAULTS, NOW)
    const baseline = baselineContact({ vendedorId, ultimaCompraEm: daysAgo(200), now: NOW, floor })
    expect(baseline).toEqual(daysAgo(75))
    const row = { _id: new Types.ObjectId(), carteiraContatoEm: baseline, ultimaCompraEm: daysAgo(200) }
    expect(matchesFilter(row, returnFilter(RETURN_DEFAULTS, NOW)!)).toBe(false)
    expect(matchesFilter(row, warningFilter(RETURN_DEFAULTS, NOW)!)).toBe(true)
    expect(daysUntilReturn(contactReference(row.carteiraContatoEm, row.ultimaCompraEm), RETURN_DEFAULTS, NOW)).toBe(15)
  })
})

describe('Cobertura temporária (issue #88)', () => {
  it('situação pelo dia de Brasília: agendada, ativa e encerrada (data fim ou encerrada antes)', () => {
    expect(coverageSituation({ inicio: '2026-10-27', fim: '2026-10-30' }, '2026-10-26')).toBe('agendada')
    expect(coverageSituation({ inicio: '2026-10-20', fim: '2026-10-30' }, '2026-10-30')).toBe('ativa')
    expect(coverageSituation({ inicio: '2026-10-20', fim: '2026-10-30' }, '2026-10-31')).toBe('encerrada')
    expect(coverageSituation({ inicio: '2026-10-20', fim: '2026-10-30', encerradaEm: new Date() }, '2026-10-25')).toBe('encerrada')
  })

  it('a data fim deve ser igual ou posterior à data início; titular e provisório diferentes', () => {
    const base = { titularId: 'a00000000000000000000000', provisorioId: 'b00000000000000000000000' }
    expect(coverageInputSchema.safeParse({ ...base, inicio: '2026-10-26', fim: '2026-10-26' }).success).toBe(true)
    const backwards = coverageInputSchema.safeParse({ ...base, inicio: '2026-10-26', fim: '2026-10-25' })
    expect(backwards.error?.issues.map((issue) => issue.message)).toContain('A data fim deve ser igual ou posterior à data início')
    const same = coverageInputSchema.safeParse({ ...base, provisorioId: base.titularId, inicio: '2026-10-26', fim: '2026-10-30' })
    expect(same.success).toBe(false)
  })

  it('sobreposição de períodos e o selo "Provisório: {nome} até dd/mm"', () => {
    expect(periodsOverlap({ inicio: '2026-10-01', fim: '2026-10-10' }, { inicio: '2026-10-10', fim: '2026-10-20' })).toBe(true)
    expect(periodsOverlap({ inicio: '2026-10-01', fim: '2026-10-09' }, { inicio: '2026-10-10', fim: '2026-10-20' })).toBe(false)
    expect(coverageBadgeLabel('Ana', '2026-10-30')).toBe('Provisório: Ana até 30/10')
  })
})

describe('Transferência em lote (issue #88)', () => {
  it('uma origem: "{n} clientes saem de {nome} e vão para {nome}"; várias: "{n} clientes vão para {nome}"', () => {
    expect(transferHeadline({ elegiveis: 30, origens: [{ id: 'j', nome: 'João', total: 30 }], paraNome: 'Maria' })).toBe('30 clientes saem de João e vão para Maria')
    expect(transferHeadline({ elegiveis: 5, origens: [{ id: 'j', nome: 'João', total: 3 }, { id: 'a', nome: 'Ana', total: 2 }], paraNome: 'Maria' })).toBe('5 clientes vão para Maria')
    expect(transferHeadline({ elegiveis: 1, origens: [{ id: null, nome: 'Bolsão', total: 1 }], paraNome: 'Maria' })).toBe('1 cliente sai do Bolsão e vai para Maria')
  })

  it('a confirmação diz quantos ficam de fora pela filial', () => {
    expect(transferLeftOutText(0, 'Maria')).toBeNull()
    expect(transferLeftOutText(2, 'Maria')).toBe('2 clientes de filial sem acesso de Maria ficam de fora')
  })

  it('resumo dos blocos com os motivos dos ignorados', () => {
    const merged = mergeTransferResults([
      { transferidos: 2, conversas: 1, ignorados: [{ id: 'x', motivo: 'fora_da_filial' }] },
      { transferidos: 1, conversas: 0, ignorados: [] },
    ])
    expect(merged.transferidos).toBe(3)
    expect(transferSummary(merged, 'Maria')).toEqual({ title: '3 clientes transferidos para Maria', lines: ['1 cliente de fora: filial sem acesso do vendedor'] })
  })
})

describe('Pedidos de carteira (issue #88)', () => {
  it('status e campos do "Pedir mais clientes"', () => {
    expect(requestStatusLabel('cliente', 'aguardando')).toBe('Aguardando aprovação')
    expect(requestStatusLabel('mais_clientes', 'aguardando')).toBe('Aguardando')
    expect(requestMoreSchema.safeParse({ motivo: 'curto', cidades: [] }).success).toBe(false)
    expect(requestMoreSchema.parse({ motivo: 'Carteira pequena depois da troca', quantidade: 10, cidades: ['Toledo'] })).toMatchObject({ quantidade: 10, cidades: ['Toledo'] })
  })
})
