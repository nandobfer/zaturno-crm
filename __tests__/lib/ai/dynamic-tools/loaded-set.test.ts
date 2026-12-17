import { describe, expect, it } from 'vitest'
import { appendLoaded, markUsed, revalidateLoaded, trimLru } from '@/lib/ai/dynamic-tools'

/** Conjunto carregado de uma conversa (ZC-88): ordem estável, revalidação e teto com LRU. */

const at = (day: number) => new Date(`2026-12-${String(day).padStart(2, '0')}T12:00:00Z`)
const names = (list: Array<{ name: string }>) => list.map((item) => item.name)

describe('conjunto carregado', () => {
  it('revalidação tira o que não é mais permitido e os repetidos, mantendo a ordem', () => {
    const result = revalidateLoaded(
      [
        { name: 'a', lastUsedAt: at(1) },
        { name: 'retirada', lastUsedAt: at(2) },
        { name: 'b', lastUsedAt: at(3) },
        { name: 'a', lastUsedAt: at(4) },
      ],
      new Set(['a', 'b']),
    )
    expect(names(result.loaded)).toEqual(['a', 'b'])
    expect(result.dropped).toBe(2)
  })

  it('acrescentar só cresce no fim e não repete', () => {
    const list = appendLoaded([{ name: 'a', lastUsedAt: at(1) }], ['b', 'a', 'c', 'b'], at(2))
    expect(names(list)).toEqual(['a', 'b', 'c'])
    expect(list[0]!.lastUsedAt).toEqual(at(1))
  })

  it('marcar uso não muda a ordem', () => {
    const list = markUsed([{ name: 'a', lastUsedAt: at(1) }, { name: 'b', lastUsedAt: at(2) }], 'a', at(9))
    expect(names(list)).toEqual(['a', 'b'])
    expect(list[0]!.lastUsedAt).toEqual(at(9))
  })

  it('teto com LRU descarta as de uso mais antigo e mantém a ordem relativa do resto', () => {
    const list = [
      { name: 'a', lastUsedAt: at(5) },
      { name: 'b', lastUsedAt: at(1) },
      { name: 'c', lastUsedAt: at(7) },
      { name: 'd', lastUsedAt: at(1) },
      { name: 'e', lastUsedAt: at(3) },
    ]
    expect(names(trimLru(list, 3))).toEqual(['a', 'c', 'e'])
    expect(names(trimLru(list, 10))).toEqual(['a', 'b', 'c', 'd', 'e'])
  })

  it('empate no uso: sai primeiro a carregada antes', () => {
    const list = [{ name: 'a', lastUsedAt: at(1) }, { name: 'b', lastUsedAt: at(1) }]
    expect(names(trimLru(list, 1))).toEqual(['b'])
  })
})
