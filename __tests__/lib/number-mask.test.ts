import { describe, expect, it } from 'vitest'
import { hasRejectedNumberChars, maskNumberTextBR, numberToTextBR, pastedNumberTextBR } from '@/lib/number-mask'

describe('máscara de número pt-BR (GO-DEV-764)', () => {
  it('coloca o ponto de milhar ao digitar e refaz os pontos já existentes', () => {
    expect(maskNumberTextBR('3500', 0)).toBe('3.500')
    expect(maskNumberTextBR('3.5000', 0)).toBe('35.000')
    expect(maskNumberTextBR('1234567,8', 2)).toBe('1.234.567,8')
  })

  it('ignora sinal de menos, letras e notação científica; inteiro não aceita vírgula', () => {
    expect(maskNumberTextBR('-12a3e9', 0)).toBe('1.239')
    expect(maskNumberTextBR('12,5', 0)).toBe('125')
    expect(maskNumberTextBR('12,5,3', 2)).toBe('12,53')
  })

  it('decimal: até 2 casas, zero antes da vírgula e sem zeros à esquerda; vazio fica vazio', () => {
    expect(maskNumberTextBR('1,234', 2)).toBe('1,23')
    expect(maskNumberTextBR(',5', 2)).toBe('0,5')
    expect(maskNumberTextBR('0007', 0)).toBe('7')
    expect(maskNumberTextBR('', 2)).toBe('')
    expect(maskNumberTextBR('-', 2)).toBe('')
  })

  it('colar: descarta expoente e sinal; no inteiro, descarta a parte decimal', () => {
    expect(pastedNumberTextBR('-3,5e9', 0)).toBe('3')
    expect(pastedNumberTextBR('-3,5e9', 2)).toBe('3,5')
    expect(pastedNumberTextBR('1.234,56', 2)).toBe('1.234,56')
    expect(pastedNumberTextBR('1234.56', 2)).toBe('1.234,56')
    expect(pastedNumberTextBR('1.234', 0)).toBe('1.234')
    expect(pastedNumberTextBR('abc', 0)).toBe('')
  })

  it('número gravado vira texto sem notação científica e com o sinal', () => {
    expect(numberToTextBR(-3.5e9)).toBe('-3.500.000.000')
    expect(numberToTextBR(1234.5)).toBe('1.234,5')
  })

  it('GO-DEV-849: aponta sinal, letra e notação científica; separadores e "R$" não contam', () => {
    expect(hasRejectedNumberChars('-3')).toBe(true)
    expect(hasRejectedNumberChars('-500abc')).toBe(true)
    expect(hasRejectedNumberChars('3,5e9')).toBe(true)
    expect(hasRejectedNumberChars('1.234,56')).toBe(false)
    expect(hasRejectedNumberChars('R$ 4.363,90')).toBe(false)
    expect(hasRejectedNumberChars('')).toBe(false)
  })
})
