import { describe, expect, it } from 'vitest'
import {
  agentOfChannel,
  assertGarimpeiroChannelSelection,
  garimpeiroCompanyChannel,
  garimpeiroTurnChannels,
  parseGarimpeiroChannel,
} from '@/features/engramind/constants'
import { agentMemoryBasePath, parseAdminScope, parseCompanyScope } from '@/features/engramind/display/agent-memory-scope'

const A = 'aaaaaaaaaaaaaaaaaaaaaaaa'
const B = 'bbbbbbbbbbbbbbbbbbbbbbbb'

describe('rede de memórias do Agente Garimpeiro (ZC-50)', () => {
  it('canais próprios, fora das redes do Atendente e do Assistente', () => {
    expect(garimpeiroTurnChannels(A)).toEqual(['zaturno/garimpeiro/global', `zaturno/garimpeiro/empresas/${A}`])
    expect(parseGarimpeiroChannel(`zaturno/garimpeiro/empresas/${A}`)).toEqual({ kind: 'empresa', companyId: A })
    expect(parseGarimpeiroChannel(`zaturno/empresas/${A}`)).toBeNull()
    expect(agentOfChannel(garimpeiroCompanyChannel(A))).toBe('garimpeiro')
    expect(agentOfChannel(`zaturno/empresas/${A}`)).toBe('vendedor')
    expect(agentOfChannel('zaturno/assistente/global')).toBe('assistente')
  })

  it('a leitura nunca alcança outra empresa nem outra rede', () => {
    expect(() => assertGarimpeiroChannelSelection([], A)).toThrow()
    expect(() => assertGarimpeiroChannelSelection([garimpeiroCompanyChannel(B)], A)).toThrow('outra empresa')
    expect(() => assertGarimpeiroChannelSelection([`zaturno/empresas/${A}`], A)).toThrow('fora da rede')
    expect(assertGarimpeiroChannelSelection(garimpeiroTurnChannels(A), A)).toHaveLength(2)
  })

  it('escopos do universo: global na administração e o da empresa (com o global em leitura)', () => {
    expect(parseAdminScope(['garimpeiro', 'global', 'v1', 'memories'])).toEqual({ scope: { kind: 'garimpeiro-global' }, rest: ['v1', 'memories'] })
    expect(parseAdminScope(['garimpeiro', 'outro'])).toBeNull()
    expect(parseCompanyScope(['garimpeiro', 'v1'])).toEqual({ scope: { kind: 'garimpeiro' }, rest: ['v1'] })
    expect(agentMemoryBasePath({ area: 'admin', scope: { kind: 'garimpeiro-global' } })).toBe('/ai/agent-memory/garimpeiro/global')
    expect(agentMemoryBasePath({ area: 'empresa', slug: 'acme', scope: { kind: 'garimpeiro' } })).toBe('/acme/agent-memory/garimpeiro')
  })
})
