import { describe, expect, it } from 'vitest'
import { layoutUniverse, parseUniverseLayoutJson, resolveUniverseLayout, universeLayoutSchema, universeUsesRelated } from '@engramind/client/react'
import { layoutFields, UNIVERSE_LAYOUT, UNIVERSE_LAYOUT_JSON } from '@/features/engramind/display/universe-layout'

/** JSON aprovado pelo dono na ZC-36 (cópia literal da especificação). */
const APPROVED = {
  $schema: 'engramind-universe-layout',
  version: 1,
  layout: 'rings',
  order: 'newest-outside',
  orderBy: 'created',
  grouping: 'similarity',
  balance: 'proportional',
  firstRadius: 150,
  ringGap: 200,
  slot: 120,
  minPerRing: 6,
  ringRotationDeg: 34.95,
  spiralSpacing: 48,
  spiralAngleDeg: 137.508,
  angleJitter: 35,
  radiusJitter: 32,
  jitterSeed: 0,
  avoidOverlap: true,
  minDistance: 42,
  particleMinPx: 10,
  particleMaxPx: 50,
  links: 'related',
  relatedMax: 1,
  authorLinks: false,
  authorHighlight: 'pulse',
  memoryPageSize: 200,
}

describe('layout fixo dos universos (ZC-36)', () => {
  it('a constante é idêntica ao JSON aprovado', () => {
    expect(UNIVERSE_LAYOUT_JSON).toEqual(APPROVED)
  })

  it('é válida para a lib e nada cai no padrão', () => {
    const fields = layoutFields(APPROVED)
    expect(universeLayoutSchema.safeParse(fields).success).toBe(true)
    expect(parseUniverseLayoutJson(JSON.stringify(APPROVED)).ok).toBe(true)
    expect(resolveUniverseLayout(UNIVERSE_LAYOUT)).toMatchObject(fields)
    expect(UNIVERSE_LAYOUT).toMatchObject(fields)
  })

  it('usa as similares (arestas e agrupamento)', () => {
    expect(universeUsesRelated(UNIVERSE_LAYOUT)).toBe(true)
  })

  it('posições determinísticas: o mesmo universo dá as mesmas posições', () => {
    const memories = Array.from({ length: 30 }, (_, index) => ({ id: `m_${index}`, channel: 'zaturno/vendedor/global', createdAt: new Date(Date.UTC(2026, 0, index + 1)).toISOString(), updatedAt: new Date(Date.UTC(2026, 0, index + 1)).toISOString() }))
    const run = () => layoutUniverse(memories as never, UNIVERSE_LAYOUT as never)
    expect(JSON.stringify([...run().entries()])).toBe(JSON.stringify([...run().entries()]))
    expect(run().size).toBe(30)
  })
})
