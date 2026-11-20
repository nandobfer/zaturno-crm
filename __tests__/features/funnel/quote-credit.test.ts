import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/features/data-sources/panels/service', () => ({ getClientCredit: vi.fn() }))

import { creditAlertFor } from '@/features/funnel/services/quote-credit'

describe('alerta de limite de crédito da cotação (RN-013, sem bloquear)', () => {
  it('total acima do limite: mostra o excedente e o limite para quem vê crédito (CA-017)', () => {
    expect(creditAlertFor(55800, 50000, true)).toEqual({ tipo: 'acima', excedente: 5800, limite: 50000 })
  })

  it('sem permissão de ver crédito: só "acima do limite", sem valores (CA-018)', () => {
    expect(creditAlertFor(55800, 50000, false)).toEqual({ tipo: 'acima', excedente: null, limite: null })
  })

  it('dentro do limite: nenhum alerta; limite zero = venda à vista; limite não informado = depende de análise', () => {
    expect(creditAlertFor(40000, 50000, true)).toBeNull()
    expect(creditAlertFor(100, 0, true)).toEqual({ tipo: 'sem_limite' })
    expect(creditAlertFor(100, null, true)).toEqual({ tipo: 'nao_informado' })
  })
})
