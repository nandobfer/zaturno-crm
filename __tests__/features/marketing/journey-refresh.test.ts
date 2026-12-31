import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Types } from 'mongoose'

/** Recálculo do resumo da origem com outro recálculo no meio (ZC-93). */

const state = vi.hoisted(() => ({ lead: {} as Record<string, unknown>, interactions: [] as Record<string, unknown>[], onFind: null as null | (() => Promise<void>) }))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/features/marketing/services/policy-service', () => ({ getRetentionPolicy: vi.fn() }))
vi.mock('@/features/marketing/services/access', () => ({ assertMarketing: vi.fn(), canViewMarketing: () => true }))
vi.mock('@/features/funnel/services/lead-access', () => ({ findScopedLead: vi.fn(), leadScopeFilter: vi.fn() }))
vi.mock('@/lib/db/models/Lead', () => ({
  Lead: {
    findOne: () => ({ lean: async () => ({ ...state.lead }) }),
    updateOne: async (filter: Record<string, unknown>, update: { $set?: Record<string, unknown>; $inc: { origemMarketingRevisao: number } }) => {
      if ((state.lead.origemMarketingRevisao ?? null) !== filter.origemMarketingRevisao) return { matchedCount: 0 }
      Object.assign(state.lead, update.$set, { origemMarketingRevisao: Number(state.lead.origemMarketingRevisao ?? 0) + 1 })
      return { matchedCount: 1 }
    },
  },
}))
vi.mock('@/lib/db/models/MarketingInteraction', () => ({
  MarketingInteraction: {
    find: () => ({
      lean: async () => {
        const read = [...state.interactions]
        const hook = state.onFind
        state.onFind = null
        await hook?.()
        return read
      },
    }),
    findOne: () => ({ lean: async () => null }),
  },
}))

import { refreshLeadOrigin } from '@/features/marketing/services/journey-query'
import { FACTORY_POLICY as policy } from '@/features/marketing/utils/expiration'

const COMPANY = '64b000000000000000000001'
const LEAD = new Types.ObjectId()
const NOW = new Date('2026-12-30T12:00:00Z')
const interaction = (day: number, natureza: string) => {
  const em = new Date(Date.UTC(2026, 11, day))
  const venceEm = new Date('2027-12-01T00:00:00Z')
  return { _id: new Types.ObjectId(), classificacao: 'anuncio_whatsapp', natureza, ocorridaEm: em, venceEm, politicaVersao: 0, autorizacao: { manifestadaEm: em, validaAte: venceEm, politicaVersao: 0 } }
}

beforeEach(() => {
  state.lead = { _id: LEAD, origemMarketing: null }
  state.interactions = []
  state.onFind = null
})

describe('refreshLeadOrigin', () => {
  it('recálculo que leu só a interação A não restaura A sobre o B gravado no meio', async () => {
    const a = interaction(10, 'aquisicao')
    const b = interaction(20, 'posterior')
    state.interactions = [a]
    state.onFind = async () => {
      state.interactions = [a, b]
      await refreshLeadOrigin(COMPANY, LEAD, { now: NOW, policy })
    }
    await refreshLeadOrigin(COMPANY, LEAD, { now: NOW, policy })
    const origem = state.lead.origemMarketing as { aquisicao: { interacaoId: unknown }; ultima: { interacaoId: unknown } }
    expect(origem.ultima.interacaoId).toEqual(b._id)
    expect(origem.aquisicao.interacaoId).toEqual(a._id)
  })
})
