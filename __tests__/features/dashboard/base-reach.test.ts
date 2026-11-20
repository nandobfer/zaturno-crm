import { describe, expect, it, vi } from 'vitest'

const chain = (value: unknown) => {
  const query = { select: () => query, lean: () => Promise.resolve(value) }
  return query
}

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/Client', () => ({
  Client: {
    find: () =>
      chain([
        { _id: 'c1', filialId: 'f1', optOut: null },
        { _id: 'c2', filialId: 'f1', optOut: { em: new Date() } },
        { _id: 'c3', filialId: 'f1', optOut: null },
        { _id: 'c4', filialId: 'f1', optOut: null },
      ]),
  },
}))
// c1 e c2 têm WhatsApp válido; c2 está em opt-out.
vi.mock('@/lib/db/models/Contact', () => ({ Contact: { find: () => chain([{ clientId: 'c1' }, { clientId: 'c2' }]), countDocuments: async () => 0 } }))
vi.mock('@/lib/db/models/Branch', () => ({ Branch: { find: () => chain([{ _id: 'f1', nome: 'Londrina' }]) } }))

import { base } from '@/features/dashboard/services/base-and-campaigns'
import { companyCtx } from '../../helpers/auth'

describe('Base: alcance pelo WhatsApp', () => {
  it('separa alcançáveis, opt-out (vence o WhatsApp) e sem WhatsApp, somando o total de clientes', async () => {
    const dto = await base(companyCtx(['diretoria']), { periodo: '30d' })
    expect(dto.alcance).toEqual({ alcancaveis: 1, optOut: 1, semWhatsapp: 2 })
    expect(dto.alcance.alcancaveis + dto.alcance.optOut + dto.alcance.semWhatsapp).toBe(dto.clientes)
  })
})
