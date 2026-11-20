import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/db/models/Lead', () => ({ Lead: {} }))

import { toDispatchDto } from '@/features/campaigns/services/dispatch-dto'

describe('disparo nas telas', () => {
  it('início, conclusão e leads da campanha; sem disparo, datas nulas', () => {
    const iniciadoEm = new Date('2026-10-05T12:00:00Z')
    expect(toDispatchDto({ disparo: { iniciadoEm, concluidoEm: null } } as never, 3)).toEqual({ iniciadoEm: iniciadoEm.toISOString(), concluidoEm: null, leads: 3 })
    expect(toDispatchDto({} as never)).toEqual({ iniciadoEm: null, concluidoEm: null, leads: 0 })
  })
})
