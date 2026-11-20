import { describe, expect, it } from 'vitest'
import { directSelectionCount, groupBranchesByRegion, toggleRegionLink } from '@/features/users/utils/link-groups'
import type { BranchDto, RegionDto } from '@/features/companies/types'

const region = (id: string, codigo: string, ativa = true): RegionDto => ({ id, companyId: 'c', codigo, nome: `Regional ${codigo}`, ativa, filiaisCount: 0 })
const branch = (id: string, regionalId: string | null): BranchDto => ({ id, companyId: 'c', codigo: id, nome: `Filial ${id}`, cidade: '', uf: 'PR', regionalId, regional: null, ativa: true })

describe('árvore empresa → regional → filiais', () => {
  const regions = [region('r34', '34'), region('r32', '32'), region('rOff', '99', false)]
  const branches = [branch('CHA', 'r32'), branch('LAG', 'r32'), branch('SIN', 'r34'), branch('MAR', null), branch('VEL', 'rOff')]

  it('agrupa por regional na ordem do código, com "Sem regional" por último', () => {
    const groups = groupBranchesByRegion(branches, regions, [])
    expect(groups.map((g) => g.region?.codigo ?? 'sem')).toEqual(['32', '34', '99', 'sem'])
    expect(groups[0]!.branches.map((b) => b.id)).toEqual(['CHA', 'LAG'])
    expect(groups[3]!.branches.map((b) => b.id)).toEqual(['MAR'])
  })

  it('regional ativa marcada cobre as filiais; inativa não cobre e só é selecionável se já vinculada', () => {
    const groups = groupBranchesByRegion(branches, regions, ['r32', 'rOff'])
    const by = (codigo: string) => groups.find((g) => g.region?.codigo === codigo)!
    expect(by('32')).toMatchObject({ covers: true, selectable: true })
    expect(by('34')).toMatchObject({ covers: false, selectable: true })
    expect(by('99')).toMatchObject({ covers: false, selectable: true })
    expect(groupBranchesByRegion(branches, regions, []).find((g) => g.region?.codigo === '99')).toMatchObject({ selectable: false })
  })

  it('regional inativa sem filial e sem vínculo não aparece; filial de regional desconhecida vai para "Sem regional"', () => {
    const groups = groupBranchesByRegion([branch('X', 'sumiu')], [region('rOff', '99', false)], [])
    expect(groups).toHaveLength(1)
    expect(groups[0]).toMatchObject({ region: null })
  })
})

describe('marcar a regional no vínculo', () => {
  const regions = [region('r32', '32'), region('r34', '34')]
  const branches = [branch('CHA', 'r32'), branch('LAG', 'r32'), branch('SIN', 'r34')]
  const group32 = () => groupBranchesByRegion(branches, regions, [])[0]!

  it('marcar a regional tira do vínculo as filiais dela marcadas uma a uma (a regional já cobre)', () => {
    const link = { companyId: 'c', filiais: ['CHA', 'SIN'], regionais: [] }
    expect(toggleRegionLink(link, group32())).toEqual({ companyId: 'c', filiais: ['SIN'], regionais: ['r32'] })
  })

  it('desmarcar a regional não traz filiais de volta', () => {
    const link = { companyId: 'c', filiais: [], regionais: ['r32'] }
    expect(toggleRegionLink(link, group32())).toEqual({ companyId: 'c', filiais: [], regionais: [] })
  })

  it('conta só as filiais do grupo marcadas uma a uma', () => {
    expect(directSelectionCount(group32(), ['CHA', 'LAG', 'SIN'])).toBe(2)
  })
})
