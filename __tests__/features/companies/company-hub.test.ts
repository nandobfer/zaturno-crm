import { describe, expect, it } from 'vitest'
import { buildHubEntries, companyReach, formatAccessTime, recentCompanies, searchCompanies, sortByRecentAccess } from '@/features/companies/utils/company-hub'
import { filterCompanies, planFilterOptions } from '@/features/companies/utils/company-filters'
import type { CompanyListItemDto } from '@/features/companies/types'
import type { MeCompany } from '@/features/users/types'
import { coverNeedsFraming } from '@/lib/companies/identity'

const companies = [
  { slug: 'agro', nome: 'CRM Agro', ultimoAcesso: '2026-10-06T13:05:00.000Z' },
  { slug: 'conc', nome: 'CRM Concessionárias', ultimoAcesso: '2026-10-05T20:40:00.000Z' },
  { slug: 'orbita', nome: 'CRM Órbita Pneus', ultimoAcesso: '2026-10-06T12:12:00.000Z' },
  { slug: 'vertice', nome: 'CRM VÃ©rtice', ultimoAcesso: null },
  { slug: 'aurora', nome: 'CRM Aurora', ultimoAcesso: '2026-09-28T12:00:00.000Z' },
]

describe('tela de seleção de empresa — regras', () => {
  it('busca por trecho do nome sem diferenciar acento nem maiúsculas', () => {
    expect(searchCompanies(companies, 'concessionarias').map((c) => c.slug)).toEqual(['conc'])
    expect(searchCompanies(companies, 'ORBITA').map((c) => c.slug)).toEqual(['orbita'])
    expect(searchCompanies(companies, '  ')).toHaveLength(companies.length)
    expect(searchCompanies(companies, 'inexistente')).toEqual([])
    // Sem espaços nem hífens (#190): "orbita-pneus" acha "Órbita Pneus".
    expect(searchCompanies(companies, 'orbita-pneus').map((c) => c.slug)).toEqual(['orbita'])
  })

  it('recentes: só as já acessadas, da mais recente para a mais antiga, no máximo 3', () => {
    expect(recentCompanies(companies).map((c) => c.slug)).toEqual(['agro', 'orbita', 'conc'])
    expect(recentCompanies([{ nome: 'Nova', ultimoAcesso: null }])).toEqual([])
  })

  it('ordem do seletor: último acesso primeiro e nunca acessadas no fim', () => {
    expect(sortByRecentAccess(companies).map((c) => c.slug)).toEqual(['agro', 'orbita', 'conc', 'aurora', 'vertice'])
  })

  it('formata o acesso como hoje/ontem com hora, ou a data', () => {
    const now = new Date(2026, 9, 6, 18, 0)
    expect(formatAccessTime(new Date(2026, 9, 6, 10, 5).toISOString(), now)).toBe('hoje, 10:05')
    expect(formatAccessTime(new Date(2026, 9, 5, 17, 40).toISOString(), now)).toBe('ontem, 17:40')
    expect(formatAccessTime(new Date(2026, 8, 28, 9, 0).toISOString(), now)).toBe('28 set')
    expect(formatAccessTime(new Date(2025, 8, 28, 9, 0).toISOString(), now)).toBe('28 set 2025')
  })
})

describe('alcance no cartão do hub (#190)', () => {
  const branches = [
    { id: 'b1', nome: 'Londrina' },
    { id: 'b2', nome: 'Maringá' },
    { id: 'b3', nome: 'Cascavel' },
  ]

  it('carteira vence; sem restrição, todas as filiais', () => {
    expect(companyReach(['carteira', 'filial'], ['b1'], branches)).toBe('Minha carteira')
    expect(companyReach([], [], branches)).toBe('Todas as filiais')
  })

  it('por filial: uma, algumas, todas ou nenhuma (só filiais ativas contam)', () => {
    expect(companyReach(['filial'], ['b1'], branches)).toBe('Filial Londrina')
    expect(companyReach(['filial'], ['b1', 'b2'], branches)).toBe('2 de 3 filiais')
    expect(companyReach(['filial'], ['b1', 'b2', 'b3'], branches)).toBe('Todas as filiais')
    expect(companyReach(['filial'], ['inativa'], branches)).toBe('Nenhuma filial')
  })
})

describe('capa (#189)', () => {
  it('fora da proporção 3:1 (2% de folga) pede o ajuste de enquadramento', () => {
    expect(coverNeedsFraming(1200, 400)).toBe(false)
    expect(coverNeedsFraming(1500, 505)).toBe(false)
    expect(coverNeedsFraming(1920, 1080)).toBe(true)
  })
})

describe('buildHubEntries (#12)', () => {
  const me = (id: string, slug: string, extra: Partial<MeCompany> = {}): MeCompany => ({
    id, slug, nome: `CRM ${slug}`, logoUrl: null, corPrimaria: '#111111', descricao: '', icone: 'predio', capa: null,
    alcance: 'Todas as filiais', filiais: [], ultimoAcesso: null, plano: null, ...extra,
  })
  const dto = (id: string, slug: string, extra: Partial<CompanyListItemDto> = {}): CompanyListItemDto => ({
    id, slug, nome: `CRM ${slug}`, ativa: true, corPrimaria: '#222222', corSecundaria: null, logoUrl: null, descricao: 'do cadastro',
    icone: 'loja', menu: 'marca', capa: null, filiaisCount: 2, usuariosCount: 7, plano: null, ...extra,
  })

  it('início: só os CRMs acessíveis, com os dados do cadastro quando ele veio', () => {
    const entries = buildHubEntries('home', [me('a', 'agro')], [dto('a', 'agro'), dto('b', 'beta')])
    expect(entries.map((e) => e.slug)).toEqual(['agro'])
    expect(entries[0]).toMatchObject({ href: '/agro', blockedReason: null, alcance: 'Todas as filiais', admin: { slug: 'agro', filiaisCount: 2, usuariosCount: 7, ativa: true } })
  })

  it('início sem cadastro (quem não é administrador): nenhum dado administrativo', () => {
    expect(buildHubEntries('home', [me('a', 'agro')], null)[0]!.admin).toBeNull()
  })

  it('administração: todas as empresas; inativa e sem vínculo ficam sem "Entrar", com o motivo', () => {
    const entries = buildHubEntries('admin', [me('a', 'agro', { alcance: '3 de 5 filiais', ultimoAcesso: '2026-10-06T13:05:00.000Z' })], [
      dto('a', 'agro'),
      dto('i', 'inativa', { ativa: false }),
      dto('s', 'sem-vinculo'),
    ])
    expect(entries.map((e) => [e.slug, e.href, e.blockedReason, e.alcance])).toEqual([
      ['agro', '/agro', null, '3 de 5 filiais'],
      ['inativa', null, 'Empresa inativa', null],
      ['sem-vinculo', null, 'Sem acesso', null],
    ])
    // Identidade vem do cadastro (mais atual que a da sessão).
    expect(entries[0]).toMatchObject({ descricao: 'do cadastro', icone: 'loja', ultimoAcesso: '2026-10-06T13:05:00.000Z' })
    expect(entries.every((e) => e.admin !== null)).toBe(true)
  })

  it('filtro da administração: busca pelo identificador e por status', () => {
    const entries = buildHubEntries('admin', [], [dto('a', 'agro'), dto('i', 'orbita-pneus', { nome: 'Pneus Sul', ativa: false })])
    expect(filterCompanies(entries, { search: 'orbita', status: [], plano: [] }).map((e) => e.slug)).toEqual(['orbita-pneus'])
    expect(filterCompanies(entries, { search: '', status: ['inativa'], plano: [] }).map((e) => e.slug)).toEqual(['orbita-pneus'])
  })

  const lua = { id: 'lua', nome: 'Lua', descontinuadoAte: null }
  const sol = { id: 'sol', nome: 'Sol', descontinuadoAte: '2026-12-01T03:00:00.000Z' }

  it('selo do plano (ZC-12): no início vem do usuário (ou do cadastro); na administração, do cadastro', () => {
    expect(buildHubEntries('home', [me('a', 'agro', { plano: lua })], null)[0]!.plano).toEqual(lua)
    expect(buildHubEntries('home', [me('a', 'agro')], [dto('a', 'agro', { plano: sol })])[0]!.plano).toEqual(sol)
    expect(buildHubEntries('home', [me('a', 'agro')], null)[0]!.plano).toBeNull()
    expect(buildHubEntries('admin', [], [dto('a', 'agro', { plano: sol }), dto('b', 'beta')]).map((e) => e.plano)).toEqual([sol, null])
  })

  it('filtro de plano (ZC-12): só as empresas nos planos marcados; opções sem repetir, em ordem alfabética', () => {
    const entries = buildHubEntries('admin', [], [dto('a', 'agro', { plano: sol }), dto('b', 'beta', { plano: lua }), dto('c', 'cana', { plano: lua }), dto('d', 'dado')])
    expect(filterCompanies(entries, { search: '', status: [], plano: ['lua'] }).map((e) => e.slug)).toEqual(['beta', 'cana'])
    expect(filterCompanies(entries, { search: '', status: [], plano: ['lua', 'sol'] }).map((e) => e.slug)).toEqual(['agro', 'beta', 'cana'])
    // Sem filtro, inclusive as sem selo.
    expect(filterCompanies(entries, { search: '', status: [], plano: [] })).toHaveLength(4)
    expect(planFilterOptions(entries)).toEqual([
      { value: 'lua', label: 'Lua' },
      { value: 'sol', label: 'Sol' },
    ])
  })
})
