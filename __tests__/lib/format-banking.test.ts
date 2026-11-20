import { describe, expect, it } from 'vitest'
import { applyBankingEdit, caretFromRightDigits, parsePastedAmountBR } from '@/lib/format'

const insert = (digitos: string) => ({ tipo: 'inserir' as const, digitos })

describe('applyBankingEdit (digitação bancária com seleção)', () => {
  it('com o valor inteiro selecionado, o dígito substitui e a contagem recomeça', () => {
    expect(applyBankingEdit('4.363,90', 0, 8, insert('1'))).toEqual({ valor: 0.01, digitosADireita: 0, vazio: false })
  })

  it('com o cursor no fim, segue a digitação pelos centavos', () => {
    let text = '0,00'
    let valor = 0
    for (const digit of '10000') {
      valor = applyBankingEdit(text, text.length, text.length, insert(digit))!.valor
      text = valor.toLocaleString('pt-BR', { minimumFractionDigits: 2 })
    }
    expect(valor).toBe(100)
  })

  it('com parte selecionada, troca só os dígitos selecionados', () => {
    // "4.363,90" com "36" selecionado (posições 2 a 4) → 4.7 3,90
    expect(applyBankingEdit('4.363,90', 2, 4, insert('7'))).toEqual({ valor: 473.9, digitosADireita: 3, vazio: false })
  })

  it('selecionar um dígito no meio e digitar muda só aquele dígito', () => {
    expect(applyBankingEdit('4.363,90', 3, 4, insert('9'))!.valor).toBe(4393.9)
  })

  it('Backspace logo depois do ponto ou da vírgula apaga o dígito anterior', () => {
    expect(applyBankingEdit('4.363,90', 2, 2, { tipo: 'apagar_antes' })).toEqual({ valor: 363.9, digitosADireita: 5, vazio: false })
    expect(applyBankingEdit('4.363,90', 6, 6, { tipo: 'apagar_antes' })!.valor).toBe(436.9)
  })

  it('Delete apaga o dígito seguinte, pulando a vírgula', () => {
    expect(applyBankingEdit('4.363,90', 5, 5, { tipo: 'apagar_depois' })).toEqual({ valor: 436.3, digitosADireita: 1, vazio: false })
  })

  it('Backspace ou Delete com tudo selecionado volta para zero', () => {
    expect(applyBankingEdit('4.363,90', 0, 8, { tipo: 'apagar_antes' })!.valor).toBe(0)
    expect(applyBankingEdit('4.363,90', 0, 8, { tipo: 'apagar_depois' })!.valor).toBe(0)
  })

  it('marca vazio quando a edição apaga todos os dígitos significativos, mas não ao digitar 0', () => {
    expect(applyBankingEdit('4.363,90', 0, 8, { tipo: 'apagar_antes' })!.vazio).toBe(true)
    expect(applyBankingEdit('0,05', 4, 4, { tipo: 'apagar_antes' })!.vazio).toBe(true)
    expect(applyBankingEdit('0,15', 4, 4, { tipo: 'apagar_antes' })!.vazio).toBe(false)
    expect(applyBankingEdit('', 0, 0, insert('0'))).toEqual({ valor: 0, digitosADireita: 0, vazio: false })
  })

  it('respeita as casas decimais e recusa valor acima do limite de dígitos', () => {
    expect(applyBankingEdit('12', 2, 2, insert('3'), 0)!.valor).toBe(123)
    expect(applyBankingEdit('9.999.999.999.999,99', 20, 20, insert('9'))).toBeNull()
  })
})

describe('caretFromRightDigits', () => {
  it('posiciona o cursor logo depois do dígito anterior, sem pular para depois do separador', () => {
    expect(caretFromRightDigits('4.363,90', 0)).toBe(8)
    expect(caretFromRightDigits('4.363,90', 2)).toBe(5)
    expect(caretFromRightDigits('4.363,90', 5)).toBe(1)
    expect(caretFromRightDigits('4.363,90', 6)).toBe(0)
  })
})

describe('parsePastedAmountBR (colar valor em reais)', () => {
  it.each(['4.363,90', '4363,90', '4363.90', 'R$ 4.363,90', ' R$\u00a04.363,90 '])('"%s" vira 4363,90', (text) => {
    expect(parsePastedAmountBR(text)).toBe(4363.9)
  })

  it('sem separador ou com ponto de milhar, o valor é em reais', () => {
    expect(parsePastedAmountBR('4363')).toBe(4363)
    expect(parsePastedAmountBR('4.363')).toBe(4363)
    expect(parsePastedAmountBR('1.234.567,89')).toBe(1234567.89)
    expect(parsePastedAmountBR('1,234,567.89')).toBe(1234567.89)
  })

  it('ignora sinal e letras; sem número não cola nada', () => {
    expect(parsePastedAmountBR('-12,50')).toBe(12.5)
    expect(parsePastedAmountBR('abc')).toBeNull()
    expect(parsePastedAmountBR('')).toBeNull()
  })

  it('arredonda para as casas do campo', () => {
    expect(parsePastedAmountBR('4363,90', 0)).toBe(4364)
    expect(parsePastedAmountBR('1,239')).toBe(1.24)
  })
})
