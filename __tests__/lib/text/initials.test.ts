import { describe, expect, it } from 'vitest'
import { initials } from '@/lib/text/initials'

describe('iniciais do avatar (GO-DEV-807)', () => {
  it('primeira letra das duas primeiras palavras, ignorando códigos', () => {
    expect(initials('02.035.572 LOURIVAL NAZIR DE CAMPOS')).toBe('LN')
    expect(initials('Letícia Brudeck')).toBe('LB')
    expect(initials('Transportadora')).toBe('T')
  })

  it('nome só com código (ou vazio) não tem iniciais: o avatar mostra o ícone', () => {
    expect(initials('02.035.572')).toBe('')
    expect(initials('')).toBe('')
    expect(initials('   ')).toBe('')
    expect(initials(null)).toBe('')
  })

  it('sempre em maiúsculas, com acento, ignorando palavras que começam com símbolo', () => {
    expect(initials('ângela souza')).toBe('ÂS')
    expect(initials('(Matriz) agro sul')).toBe('AS')
    expect(initials('  Maria   de  Souza ')).toBe('MD')
  })
})
