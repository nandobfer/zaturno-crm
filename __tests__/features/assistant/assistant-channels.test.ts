import { describe, expect, it } from 'vitest'
import {
  ASSISTANT_COMPANIES_SUBSCRIPTION_TARGET,
  ASSISTANT_GLOBAL_CHANNEL,
  ASSISTANT_USERS_SUBSCRIPTION_TARGET,
  COMPANIES_SUBSCRIPTION_TARGET,
  agentOfChannel,
  assertAssistantChannelSelection,
  assistantCompanyChannel,
  assistantTurnChannels,
  assistantUserChannel,
  companyChannel,
  parseAssistantChannel,
} from '@/features/engramind/constants'

const A = 'aaaaaaaaaaaaaaaaaaaaaaaa'
const B = 'bbbbbbbbbbbbbbbbbbbbbbbb'
const U1 = '111111111111111111111111'
const U2 = '222222222222222222222222'

describe('canais do Agente Assistente no Engramind', () => {
  it('global, um por empresa e um por pessoa (independente de empresa)', () => {
    expect(ASSISTANT_GLOBAL_CHANNEL).toBe('zaturno/assistente/global')
    expect(assistantCompanyChannel(A)).toBe(`zaturno/assistente/empresas/${A}`)
    expect(assistantUserChannel(U1)).toBe(`zaturno/assistente/usuarios/${U1}`)
    expect(() => assistantUserChannel('nao-e-id')).toThrow()
  })

  it('a rede é separada da do Agente Vendedor (nenhum prefixo alcança o outro)', () => {
    expect(assistantCompanyChannel(A).startsWith(COMPANIES_SUBSCRIPTION_TARGET.slice(0, -1))).toBe(false)
    expect(companyChannel(A).startsWith(ASSISTANT_COMPANIES_SUBSCRIPTION_TARGET.slice(0, -1))).toBe(false)
    expect(ASSISTANT_USERS_SUBSCRIPTION_TARGET).toBe('zaturno/assistente/usuarios/*')
    expect(agentOfChannel(companyChannel(A))).toBe('vendedor')
    expect(agentOfChannel(assistantUserChannel(U1))).toBe('assistente')
    expect(agentOfChannel('outro/canal')).toBeNull()
  })

  it('lê o slug de volta', () => {
    expect(parseAssistantChannel(ASSISTANT_GLOBAL_CHANNEL)).toEqual({ kind: 'global' })
    expect(parseAssistantChannel(assistantCompanyChannel(A))).toEqual({ kind: 'empresa', companyId: A })
    expect(parseAssistantChannel(assistantUserChannel(U1))).toEqual({ kind: 'usuario', userId: U1 })
    expect(parseAssistantChannel(`zaturno/assistente/usuarios/${U1}/x`)).toBeNull()
  })

  it('o turno lê global + pessoa + empresa aberta (só global + pessoa fora de um CRM)', () => {
    expect(assistantTurnChannels(U1, A)).toEqual([ASSISTANT_GLOBAL_CHANNEL, assistantUserChannel(U1), assistantCompanyChannel(A)])
    expect(assistantTurnChannels(U1, null)).toEqual([ASSISTANT_GLOBAL_CHANNEL, assistantUserChannel(U1)])
  })

  it('isolamento: nunca vazia, nem canal de outra empresa, nem de outra pessoa', () => {
    expect(() => assertAssistantChannelSelection([], { companyId: A, userId: U1 })).toThrow(/vazia/)
    expect(() => assertAssistantChannelSelection([assistantCompanyChannel(B)], { companyId: A, userId: U1 })).toThrow(/outra empresa/)
    expect(() => assertAssistantChannelSelection([assistantUserChannel(U2)], { companyId: A, userId: U1 })).toThrow(/outra pessoa/)
    expect(() => assertAssistantChannelSelection([companyChannel(A)], { companyId: A, userId: U1 })).toThrow(/fora da rede/)
    expect(assertAssistantChannelSelection(assistantTurnChannels(U1, A), { companyId: A, userId: U1 })).toHaveLength(3)
  })
})
