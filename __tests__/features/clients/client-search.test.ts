import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ contactFind: vi.fn() }))

const chain = (rows: unknown) => ({ select: () => ({ limit: () => ({ lean: async () => rows }) }) })

vi.mock('@/lib/db/models/Contact', () => ({ Contact: { find: (filter: unknown) => chain(mocks.contactFind(filter)) } }))

import { clientSearchFilter } from '@/features/clients/services/client-search'

beforeEach(() => {
  mocks.contactFind.mockReset().mockReturnValue([])
})

describe('busca de clientes por celular (#129, DEF-06)', () => {
  it.each(['11999990001', '(11) 99999-0001', '+55 11 99999-0001'])('"%s" procura celular e fixo dos contatos ativos com cliente, na empresa', async (busca) => {
    mocks.contactFind.mockReturnValue([{ clientId: 'cl1' }, { clientId: 'cl2' }])
    const filter = await clientSearchFilter('co1', busca)

    const contactQuery = mocks.contactFind.mock.calls[0][0]
    const digits = busca.replace(/\D/g, '')
    expect(contactQuery).toEqual({
      companyId: 'co1',
      clientId: { $ne: null },
      arquivadoEm: null,
      $or: [{ celular: { $regex: digits } }, { telefone: { $regex: digits } }],
    })
    // Encontra pelo telefone OU pelo texto de sempre (razão social, documento...).
    expect(filter).toEqual({ $or: [{ busca: expect.any(RegExp) }, { _id: { $in: ['cl1', 'cl2'] } }] })
  })

  it('telefone sem contato: fica só a busca de texto (documento com os mesmos dígitos continua achando)', async () => {
    const filter = await clientSearchFilter('co1', '11222333000181')
    expect(filter).toEqual({ busca: /11222333000181/ })
  })

  it('texto, termo com menos de 4 dígitos ou vazio não consulta contatos', async () => {
    expect(await clientSearchFilter('co1', 'são joão')).toEqual({ busca: /sao joao/ })
    expect(await clientSearchFilter('co1', '123')).toEqual({ busca: /123/ })
    expect(await clientSearchFilter('co1', '   ')).toBeNull()
    expect(await clientSearchFilter('co1', undefined)).toBeNull()
    expect(mocks.contactFind).not.toHaveBeenCalled()
  })
})
