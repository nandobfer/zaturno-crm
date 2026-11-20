import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({ requireCompany: vi.fn(), aggregate: vi.fn() }))

vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn() }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/Client', () => ({ Client: { aggregate: mocks.aggregate } }))

import { GET } from '@/app/api/[slug]/campaigns/city-suggestions/route'
import { AuthorizationError } from '@/lib/auth/errors'
import { companyCtx, IDS } from '../../helpers/auth'

const params = { params: Promise.resolve({ slug: 'acme' }) }
const get = (query: string) => GET(new NextRequest(`http://x/api/acme/campaigns/city-suggestions?${query}`), params)
const group = (cidade: string, uf: string, clientes: number) => ({ _id: { cidade, uf }, clientes })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requireCompany.mockResolvedValue(companyCtx(['gerente']))
  mocks.aggregate.mockResolvedValue([group('Uberlândia', 'MG', 3), group('Uberaba', 'MG', 9), group('Rio Verde', 'GO', 20), group('Uberlandia', 'GO', 1)])
})

describe('GET /api/{slug}/campaigns/city-suggestions', () => {
  it('filtra pela empresa e pelo escopo de filial; busca sem acento/caixa, UFs escolhidas primeiro', async () => {
    const res = await get('q=UBERL&ufs=go')
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.data).toEqual([
      { cidade: 'Uberlandia', uf: 'GO', clientes: 1 },
      { cidade: 'Uberlândia', uf: 'MG', clientes: 3 },
    ])
    const match = mocks.aggregate.mock.calls[0]![0][0].$match
    expect(String(match.companyId)).toBe(IDS.companyA)
    expect(match.filialId.$in.map(String)).toEqual([IDS.branch1])
  })

  it('ordena por quantidade de clientes e limita a 10', async () => {
    mocks.aggregate.mockResolvedValue(Array.from({ length: 15 }, (_, i) => group(`Cidade ${i}`, 'SP', i)))
    const body = await (await get('q=cidade')).json()
    expect(body.data).toHaveLength(10)
    expect(body.data[0]).toEqual({ cidade: 'Cidade 14', uf: 'SP', clientes: 14 })
  })

  it('termo curto → 400 sem consultar o banco', async () => {
    expect((await get('q=u')).status).toBe(400)
    expect(mocks.aggregate).not.toHaveBeenCalled()
  })

  it('sem campaigns.edit → 403; slug inexistente/sem acesso → 404', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['diretoria']))
    expect((await get('q=uber')).status).toBe(403)
    mocks.requireCompany.mockRejectedValue(new AuthorizationError(404))
    expect((await get('q=uber')).status).toBe(404)
    expect(mocks.aggregate).not.toHaveBeenCalled()
  })
})
