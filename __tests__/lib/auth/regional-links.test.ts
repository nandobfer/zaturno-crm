import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  regions: [] as Array<{ _id: string; companyId: string; ativa: boolean }>,
  branches: [] as Array<{ _id: string; companyId: string; regionalId: string }>,
  regionFind: vi.fn(),
}))

const chain = (value: unknown) => ({ select: () => ({ lean: () => Promise.resolve(value) }) })

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
// Os mocks aplicam os mesmos filtros do banco (ids, ativa, regionalId).
vi.mock('@/lib/db/models/Region', () => ({
  Region: {
    find: (filter: { _id: { $in: string[] }; ativa: boolean }) => {
      mocks.regionFind(filter)
      return chain(mocks.regions.filter((r) => filter._id.$in.includes(r._id) && r.ativa === filter.ativa))
    },
  },
}))
vi.mock('@/lib/db/models/Branch', () => ({
  Branch: {
    find: (filter: { regionalId: { $in: string[] } }) => chain(mocks.branches.filter((b) => filter.regionalId.$in.map(String).includes(b.regionalId))),
  },
}))

import { expandRegionalLinks } from '@/lib/auth/regional-links'
import { hasAssociatedBranch } from '@/features/roles/utils/has-associated-branch'
import { IDS } from '../../helpers/auth'

const SUL = 'cccccccccccccccccccccccc'
const NORTE = 'dddddddddddddddddddddddd'
const B3 = '333333333333333333333333'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.regions = [
    { _id: SUL, companyId: IDS.companyA, ativa: true },
    { _id: NORTE, companyId: IDS.companyA, ativa: false },
  ]
  mocks.branches = [
    { _id: IDS.branch1, companyId: IDS.companyA, regionalId: SUL },
    { _id: IDS.branch2, companyId: IDS.companyA, regionalId: SUL },
    { _id: B3, companyId: IDS.companyA, regionalId: NORTE },
  ]
})

describe('vínculo por regional → filiais', () => {
  it('soma as filiais da regional às filiais vinculadas direto, sem repetir', async () => {
    const [link] = await expandRegionalLinks([{ companyId: IDS.companyA, filiais: [IDS.branch1], regionais: [SUL] }])
    expect(link!.filiais.sort()).toEqual([IDS.branch1, IDS.branch2].sort())
  })

  it('filial nova na regional entra sem editar o usuário', async () => {
    const link = { companyId: IDS.companyA, filiais: [], regionais: [SUL] }
    expect((await expandRegionalLinks([link]))[0]!.filiais).toHaveLength(2)
    mocks.branches.push({ _id: '444444444444444444444444', companyId: IDS.companyA, regionalId: SUL })
    expect((await expandRegionalLinks([link]))[0]!.filiais).toContain('444444444444444444444444')
  })

  it('regional inativa não dá acesso: escopo fica vazio, nunca global', async () => {
    const [link] = await expandRegionalLinks([{ companyId: IDS.companyA, filiais: [], regionais: [NORTE] }])
    expect(link!.filiais).toEqual([])
  })

  it('regional de outra empresa é ignorada (o vínculo nunca atravessa empresas)', async () => {
    const [link] = await expandRegionalLinks([{ companyId: IDS.companyB, filiais: [], regionais: [SUL] }])
    expect(link!.filiais).toEqual([])
  })

  it('sem regional vinculada, não consulta o banco', async () => {
    const links = [{ companyId: IDS.companyA, filiais: [IDS.branch1], regionais: [] }]
    expect(await expandRegionalLinks(links)).toEqual(links)
    expect(mocks.regionFind).not.toHaveBeenCalled()
  })
})

describe('perfil com escopo de filial', () => {
  it('regional vinculada conta como filial associada', () => {
    expect(hasAssociatedBranch({ empresas: [{ filiais: [], regionais: [SUL] }] })).toBe(true)
    expect(hasAssociatedBranch({ empresas: [{ filiais: [], regionais: [] }] })).toBe(false)
  })
})
