import { describe, expect, it } from 'vitest'
import { accentInsensitivePattern, matchesSearch, phoneDigits } from '@/lib/text/search'

const matches = (term: string, value: string) => new RegExp(accentInsensitivePattern(term)!, 'i').test(value)

describe('regra única de busca das listas (#74)', () => {
  it('ignora acento e maiúsculas nos dois sentidos', () => {
    for (const term of ['agrícolas', 'agricolas', 'AGRICOLAS']) {
      expect(matches(term, 'pneus agricolas')).toBe(true)
      expect(matches(term, 'Pneus Agrícolas - 2026')).toBe(true)
    }
  })

  it('telefone em qualquer formato vira só dígitos; a partir de 4 dígitos', () => {
    expect(phoneDigits('99999')).toBe('99999')
    expect(phoneDigits('(11) 99999-0001')).toBe('11999990001')
    expect(phoneDigits('+55 11 99999 0001')).toBe('5511999990001')
    expect(phoneDigits('123')).toBeNull()
    // Texto com números não é telefone (não procura "2024" nos telefones).
    expect(phoneDigits('Loja 2024')).toBeNull()
    for (const term of ['99999', '(11) 99999-0001', '5511999990001', '11 99999 0001']) {
      expect('5511999990001'.includes(phoneDigits(term)!)).toBe(true)
    }
  })

  it('com 1 caractere busca só no nome; a partir de 2, também nos códigos', () => {
    expect(matchesSearch('4', 'Pneu aro 14', 'SKU-0004')).toBe(true)
    expect(matchesSearch('4', 'Pneu', 'SKU-0004')).toBe(false)
    expect(matchesSearch('04', 'Pneu', 'SKU-0004')).toBe(true)
    expect(matchesSearch('oleo', 'Óleo 15W40')).toBe(true)
    expect(matchesSearch('', 'Qualquer')).toBe(true)
  })
})
