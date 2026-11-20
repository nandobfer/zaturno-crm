import { describe, expect, it } from 'vitest'
import { maskPhoneBR } from '@/lib/phone-mask'
import { normalizePhone } from '@/features/clients/utils/phone'

describe('máscara de telefone brasileiro (GO-DEV-831)', () => {
  it('celular com 11 dígitos e fixo com 10 dígitos', () => {
    expect(maskPhoneBR('43900000001')).toBe('(43) 90000-0001')
    expect(maskPhoneBR('4133330000')).toBe('(41) 3333-0000')
  })

  it('formata aos poucos, sem separador sobrando no fim (o Backspace não trava)', () => {
    expect(maskPhoneBR('')).toBe('')
    expect(maskPhoneBR('4')).toBe('(4')
    expect(maskPhoneBR('43')).toBe('(43')
    expect(maskPhoneBR('(43) ')).toBe('(43')
    expect(maskPhoneBR('439')).toBe('(43) 9')
    expect(maskPhoneBR('439000')).toBe('(43) 9000')
    expect(maskPhoneBR('(43) 9000-')).toBe('(43) 9000')
    expect(maskPhoneBR('4390000')).toBe('(43) 9000-0')
  })

  it('refaz a máscara do texto já formatado e corta no 11º dígito', () => {
    expect(maskPhoneBR('(43) 9000-00001')).toBe('(43) 90000-0001')
    expect(maskPhoneBR('(43) 90000-00019')).toBe('(43) 90000-0001')
    expect(maskPhoneBR('43a9000b00001')).toBe('(43) 90000-0001')
  })

  it('colado com o código do país sem + perde o 55', () => {
    expect(maskPhoneBR('55 43 90000-0001', true)).toBe('(43) 90000-0001')
    expect(maskPhoneBR('5543900000001', true)).toBe('(43) 90000-0001')
  })

  it('DDD 55 digitado com um dígito a mais mantém o DDD (o 55 só sai quando colado)', () => {
    expect(maskPhoneBR('(55) 99999-00001')).toBe('(55) 99999-0000')
    expect(maskPhoneBR('559999900001')).toBe('(55) 99999-0000')
  })

  it('internacional (+) e prefixo 0 ficam sem máscara', () => {
    expect(maskPhoneBR('+55 (41) 99999-0000')).toBe('+55 (41) 99999-0000')
    expect(maskPhoneBR('+1 415 555 0100x')).toBe('+1 415 555 0100')
    expect(maskPhoneBR('041999990000')).toBe('041999990000')
  })

  it('o texto mascarado grava o mesmo E.164 que só os dígitos', () => {
    expect(normalizePhone(maskPhoneBR('43900000001')).e164).toBe(normalizePhone('43900000001').e164)
    expect(normalizePhone(maskPhoneBR('4133330000')).e164).toBe(normalizePhone('4133330000').e164)
  })
})
