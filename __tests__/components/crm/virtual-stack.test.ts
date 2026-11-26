import { describe, expect, it } from 'vitest'
import { rangeWithPinned } from '@/components/crm/virtual-stack'

/** ZC-52: o item fixado (ex.: em edição) continua montado mesmo fora da janela do TanStack Virtual. */

const range = { startIndex: 10, endIndex: 12, overscan: 1, count: 60 }

describe('rangeWithPinned', () => {
  it('acrescenta o índice fixado fora da janela, em ordem', () => {
    expect(rangeWithPinned(range, 55)).toEqual([9, 10, 11, 12, 13, 55])
    expect(rangeWithPinned(range, 2)).toEqual([2, 9, 10, 11, 12, 13])
  })

  it('sem fixado, fixado já na janela ou fora da lista: a faixa padrão', () => {
    expect(rangeWithPinned(range, null)).toEqual([9, 10, 11, 12, 13])
    expect(rangeWithPinned(range, 11)).toEqual([9, 10, 11, 12, 13])
    expect(rangeWithPinned(range, 60)).toEqual([9, 10, 11, 12, 13])
    expect(rangeWithPinned(range, -1)).toEqual([9, 10, 11, 12, 13])
  })
})
