import { describe, expect, it } from 'vitest'
import { normalizeLandline } from '@/features/clients/utils/phone'

describe('telefone fixo', () => {
  it('normaliza só fixo brasileiro (DDD + 8 dígitos de 2 a 5), sem o 9 inserido no celular', () => {
    expect(normalizeLandline('(45) 3333-4444')).toBe('554533334444')
    expect(normalizeLandline('+55 45 3333-4444')).toBe('554533334444')
    expect(normalizeLandline('(45) 99999-4444')).toBeNull()
    expect(normalizeLandline('(45) 9999-4444')).toBeNull()
    expect(normalizeLandline('(00) 3333-4444')).toBeNull()
  })
})
