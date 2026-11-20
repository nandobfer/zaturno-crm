import { describe, expect, it } from 'vitest'
import { Types } from 'mongoose'
import { bolsaoMotivoForRelease, bolsaoTransition, clientBolsaoReasonLabel, clientSellerLabel } from '@/features/clients/utils/client-bolsao'
import { withoutUnassignedClients } from '@/features/clients/services/client-access'
import { IMPOSSIBLE_FILTER } from '@/lib/permissions/scope-query'
import { backfillMark } from '@/lib/db/migrations/client-bolsao'

const NOW = new Date('2026-10-21T12:00:00Z')
const SELLER = '444444444444444444444444'

describe('Bolsão de clientes: marca (desde, motivo, dono anterior)', () => {
  it('o dono devolve: entra no Bolsão como "devolvido", com quem era o dono', () => {
    expect(bolsaoTransition({ before: SELLER, after: null, current: null, motivo: bolsaoMotivoForRelease('devolucao'), now: NOW })).toEqual({ desde: NOW, motivo: 'devolvido', deUserId: SELLER })
  })

  it('cliente novo sem vendedor: "Nunca teve dono"; com vendedor, sem marca', () => {
    expect(bolsaoTransition({ before: undefined, after: null, current: null, motivo: 'devolvido', now: NOW })).toEqual({ desde: NOW, motivo: 'nunca_teve_dono', deUserId: null })
    expect(bolsaoTransition({ before: undefined, after: SELLER, current: null, motivo: 'devolvido', now: NOW })).toBeUndefined()
  })

  it('ganhar um vendedor limpa a marca; continuar sem dono mantém o tempo no Bolsão', () => {
    const current = { desde: new Date('2026-10-01'), motivo: 'devolvido' as const, deUserId: SELLER }
    expect(bolsaoTransition({ before: null, after: SELLER, current, motivo: 'devolvido', now: NOW })).toBeNull()
    expect(bolsaoTransition({ before: null, after: null, current, motivo: 'devolvido', now: NOW })).toBeUndefined()
    // Sem dono e sem marca (dado antigo): marca agora, sem inventar dono.
    expect(bolsaoTransition({ before: null, after: null, current: null, motivo: 'devolvido', now: NOW })).toEqual({ desde: NOW, motivo: 'nunca_teve_dono', deUserId: null })
  })

  it('textos dos motivos', () => {
    expect(clientBolsaoReasonLabel('devolvido', 'Ana')).toBe('Devolvido por Ana')
    expect(clientBolsaoReasonLabel('sem_contato', 'Ana')).toBe('Voltou de Ana por falta de contato')
    expect(clientBolsaoReasonLabel('sem_acesso_filial', null)).toBe('Vendedor sem acesso à filial')
    expect(clientBolsaoReasonLabel('nunca_teve_dono', null)).toBe('Nunca teve dono')
    expect(clientBolsaoReasonLabel(bolsaoMotivoForRelease('sem_venda'), 'Ana', 15)).toBe('Voltou de Ana sem venda em 15 dias')
  })

  it('"Sem vendedor" vira "Bolsão" nas telas de clientes', () => {
    expect(clientSellerLabel({ vendedorId: null, vendedorNome: null })).toBe('Bolsão')
    expect(clientSellerLabel({ vendedorId: SELLER, vendedorNome: 'Ana' })).toBe('Ana')
    expect(clientSellerLabel({ vendedorId: SELLER, vendedorNome: null })).toBe('Vendedor sem acesso')
  })
})

describe('escopo de clientes sem "Ver o Bolsão"', () => {
  it('carteira restrita: tira os sem vendedor; sem nenhum próprio, escopo vazio', () => {
    const me = new Types.ObjectId(SELLER)
    expect(withoutUnassignedClients({ companyId: 'c', vendedorId: { $in: [me, null] } })).toEqual({ companyId: 'c', vendedorId: { $in: [me] } })
    expect(withoutUnassignedClients({ companyId: 'c', vendedorId: { $in: [null] } })).toEqual({ ...IMPOSSIBLE_FILTER })
  })

  it('carteira sem restrição: o filtro volta igual', () => {
    expect(withoutUnassignedClients({ companyId: 'c', filialId: { $in: [] } })).toEqual({ companyId: 'c', filialId: { $in: [] } })
  })
})

describe('migração do Bolsão de clientes', () => {
  const client = { _id: new Types.ObjectId(), companyId: new Types.ObjectId(), updatedAt: new Date('2026-09-01') }

  it('com devolução auditada: "devolvido", desde a auditoria e com o dono anterior', () => {
    const mark = backfillMark(client, { entidadeId: String(client._id), timestamp: new Date('2026-10-02'), dadosAnteriores: { vendedorId: SELLER } })
    expect(mark).toMatchObject({ desde: new Date('2026-10-02'), motivo: 'devolvido' })
    expect(String(mark.deUserId)).toBe(SELLER)
  })

  it('sem auditoria: "Nunca teve dono", desde a última alteração', () => {
    expect(backfillMark(client, undefined)).toEqual({ desde: new Date('2026-09-01'), motivo: 'nunca_teve_dono', deUserId: null })
  })
})
