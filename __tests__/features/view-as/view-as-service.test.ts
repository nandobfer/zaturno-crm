import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  filter: { current: null as Record<string, unknown> | null },
  rows: [] as Array<Record<string, unknown>>,
  count: vi.fn(),
  limit: vi.fn(),
  listAssignments: vi.fn(),
  getRoles: vi.fn(),
  create: vi.fn(),
  findCompany: vi.fn(),
  applyResolution: vi.fn(),
}))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/User', () => ({
  User: {
    find: (filter: Record<string, unknown>) => {
      mocks.filter.current = filter
      const chain = {
        select: () => chain,
        collation: () => chain,
        sort: () => chain,
        limit: (n: number) => {
          mocks.limit(n)
          return chain
        },
        lean: async () => mocks.rows,
      }
      return chain
    },
    countDocuments: mocks.count,
  },
}))
vi.mock('@/lib/db/models/Branch', () => ({ Branch: {} }))
vi.mock('@/lib/db/models/Role', () => ({ Role: {} }))
vi.mock('@/lib/db/models/AuditLog', () => ({ AuditLog: { create: mocks.create } }))
vi.mock('@/lib/auth/access', () => ({ getRolesByIds: mocks.getRoles }))
vi.mock('@/lib/auth/server', () => ({ findActiveCompanyBySlug: mocks.findCompany }))
vi.mock('@/lib/auth/view-as', () => ({ applyResolution: mocks.applyResolution }))
vi.mock('@/features/users/services/account-admin', () => ({ listAssignments: mocks.listAssignments }))
vi.mock('@/lib/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn() }, loggerFor: () => ({ info: vi.fn(), error: vi.fn() }) }))

import { recordViewAsEvent, searchViewAsUsers } from '@/features/view-as/services/view-as-service'
import { buildAuthContext } from '@/lib/auth/context'
import { accentInsensitivePattern } from '@/lib/text/search'
import { IDS, makeUser } from '../../helpers/auth'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.rows = []
  mocks.count.mockResolvedValue(0)
  mocks.listAssignments.mockResolvedValue(new Map())
  mocks.getRoles.mockResolvedValue([])
})

describe('busca de usuários do "Selecionar usuário"', () => {
  it('padrão sem acento nem maiúsculas, com caracteres especiais escapados', () => {
    const pattern = accentInsensitivePattern('José.')!
    expect(new RegExp(pattern, 'i').test('JOSE.')).toBe(true)
    expect(new RegExp(pattern, 'i').test('josé.')).toBe(true)
    expect(new RegExp(pattern, 'i').test('josex')).toBe(false)
    expect(accentInsensitivePattern('   ')).toBeNull()
  })

  it('sem busca: só ativos, limitados a 20', async () => {
    await searchViewAsUsers({ q: '', limit: 20 })
    expect(mocks.filter.current).toEqual({ ativo: { $ne: false } })
    expect(mocks.limit).toHaveBeenCalledWith(20)
  })

  it('com busca: filtra nome ou e-mail no servidor e devolve os cargos ativos de cada usuário', async () => {
    mocks.rows = [{ _id: 'u1', nome: 'Ana', email: 'ana@x.com', authId: 'auth-ana' }]
    mocks.count.mockResolvedValue(1)
    mocks.listAssignments.mockResolvedValue(new Map([['auth-ana', { roles: ['r1', 'r2'] }]]))
    mocks.getRoles.mockResolvedValue([
      { id: 'r1', nome: 'Vendedor', cor: 'azul', posicao: 3, ativo: true, permissoes: [] },
      { id: 'r2', nome: 'Antigo', cor: 'cinza', posicao: 2, ativo: false, permissoes: [] },
    ])
    const result = await searchViewAsUsers({ q: 'ana', limit: 20 })
    expect(mocks.filter.current?.$or).toEqual([
      { nome: { $regex: '[aáàâãä][nñ][aáàâãä]', $options: 'i' } },
      { email: { $regex: '[aáàâãä][nñ][aáàâãä]', $options: 'i' } },
    ])
    expect(result).toEqual({ total: 1, items: [{ id: 'u1', nome: 'Ana', email: 'ana@x.com', cargos: [{ id: 'r1', nome: 'Vendedor', cor: 'azul' }] }] })
  })
})

describe('auditoria do início/troca/fim', () => {
  it('grava quem simulou, o alvo relido no servidor, a filial e a empresa atual', async () => {
    const real = buildAuthContext(makeUser(['admin']))
    mocks.findCompany.mockResolvedValue({ id: IDS.companyA, slug: 'acme' })
    mocks.applyResolution.mockResolvedValue({ ctx: { viewAs: { alvoNome: 'Gerente', filial: { id: IDS.branch1, nome: 'Centro' } } } })
    await recordViewAsEvent(real, { evento: 'troca', viewAs: { tipo: 'cargo', roleId: 'r9', escolhas: { filial: IDS.branch1 } }, slug: 'acme' })
    expect(mocks.create).toHaveBeenCalledWith(
      expect.objectContaining({
        companyId: IDS.companyA,
        userId: IDS.user,
        entidade: 'Simulacao',
        entidadeId: 'r9',
        acao: 'SIMULACAO_TROCA',
        dadosNovos: { tipo: 'cargo', alvoId: 'r9', alvoNome: 'Gerente', filialId: IDS.branch1, filialNome: 'Centro', empresa: { id: IDS.companyA, slug: 'acme' } },
      }),
    )
  })
})
