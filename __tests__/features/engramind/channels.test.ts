import { describe, expect, it } from 'vitest'
import { GLOBAL_CHANNEL, assertChannelSelection, companyChannel, contactChannel, parseMemoryChannel, turnChannels } from '@/features/engramind/constants'

const A = 'aaaaaaaaaaaaaaaaaaaaaaaa'
const B = 'bbbbbbbbbbbbbbbbbbbbbbbb'
const C1 = 'c1c1c1c1c1c1c1c1c1c1c1c1'

describe('canais do Agente Vendedor no Engramind', () => {
  it('monta global, empresa e contato aninhado sob a empresa', () => {
    expect(GLOBAL_CHANNEL).toBe('zaturno/vendedor/global')
    expect(companyChannel(A)).toBe(`zaturno/empresas/${A}`)
    expect(contactChannel(A, C1)).toBe(`zaturno/empresas/${A}/contatos/${C1}`)
    expect(turnChannels(A, C1)).toEqual({ permanentes: [GLOBAL_CHANNEL, `zaturno/empresas/${A}`], contato: [`zaturno/empresas/${A}/contatos/${C1}`] })
  })

  it('recusa id que não é ObjectId (nunca vira segmento de slug)', () => {
    expect(() => companyChannel('acme')).toThrow()
    expect(() => contactChannel(A, '../outra')).toThrow()
  })

  it('lê o slug de volta e ignora o que não é da rede', () => {
    expect(parseMemoryChannel(GLOBAL_CHANNEL)).toEqual({ kind: 'global' })
    expect(parseMemoryChannel(companyChannel(A))).toEqual({ kind: 'empresa', companyId: A })
    expect(parseMemoryChannel(contactChannel(A, C1))).toEqual({ kind: 'contato', companyId: A, contactId: C1 })
    expect(parseMemoryChannel(`zaturno/empresas/${A}/outros/${C1}`)).toBeNull()
    expect(parseMemoryChannel('dndicas/maddox')).toBeNull()
  })

  it('seleção de leitura nunca vazia e nunca com canal de outra empresa', () => {
    expect(assertChannelSelection([GLOBAL_CHANNEL, companyChannel(A), contactChannel(A, C1)], A)).toHaveLength(3)
    expect(() => assertChannelSelection([], A)).toThrow(/vazia/)
    expect(() => assertChannelSelection([companyChannel(B)], A)).toThrow(/outra empresa/)
    expect(() => assertChannelSelection([contactChannel(B, C1)], A)).toThrow(/outra empresa/)
    expect(() => assertChannelSelection([companyChannel(A)], null)).toThrow()
    expect(() => assertChannelSelection(['zaturno/empresas/*'], A)).toThrow()
  })
})
