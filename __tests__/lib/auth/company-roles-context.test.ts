import { describe, expect, it } from 'vitest'
import { simulatedPermissions, toRoleLike } from '@nandobfer/perfix'
import { applyViewAs, buildAuthContext, buildCompanyContext, type AuthContext } from '@/lib/auth/context'
import { IDS, makeCompany, makeRoleRow, makeUser, vinculo } from '../../helpers/auth'

/** Vínculo com perfis próprios NESTA empresa (ZC-17), já carregados como o servidor entrega. */
const vinculoComPerfis = (companyId: string, slugs: string[], filiais: string[] = [IDS.branch1]) => ({
  ...vinculo(companyId, filiais),
  roles: slugs.map((slug) => toRoleLike(makeRoleRow(slug))),
})

describe('perfil por empresa (ZC-17)', () => {
  it('com perfis no vínculo, eles SUBSTITUEM os globais dentro da empresa (permissões e escopos)', async () => {
    const auth = buildAuthContext(makeUser(['vendedor'], [vinculoComPerfis(IDS.companyA, ['diretoria']), vinculo(IDS.companyB, [IDS.branch1])]))
    const a = buildCompanyContext(auth, makeCompany(IDS.companyA))!
    const b = buildCompanyContext(auth, makeCompany(IDS.companyB))!

    expect(a.can('portfolios.view')).toBe(true)
    expect(a.auth.roles.map((role) => role.slug)).toEqual(['diretoria'])
    // Diretoria não restringe filial nem carteira: a carteira do Vendedor global não vale aqui.
    expect(await a.scopedFilter('funnel.view', { filial: 'filialId', carteira: 'responsavelId' })).toEqual({ companyId: expect.anything() })

    // Empresa sem perfil próprio no vínculo: valem os globais (Vendedor, com a carteira).
    expect(b.can('portfolios.view')).toBe(false)
    expect(await b.scopedFilter('funnel.view', { filial: 'filialId', carteira: 'responsavelId' })).toHaveProperty('responsavelId')
  })

  it('fora da empresa (contexto global) continuam só os perfis globais', () => {
    const auth = buildAuthContext(makeUser(['vendedor'], [vinculoComPerfis(IDS.companyA, ['diretoria'])]))
    expect(auth.can('portfolios.view')).toBe(false)
    expect(auth.roles.map((role) => role.slug)).toEqual(['vendedor'])
  })

  it('perfil do vínculo inativo não conta: valem os globais', () => {
    const link = { ...vinculo(IDS.companyA), roles: [toRoleLike(makeRoleRow('diretoria', { ativo: false }))] }
    const ctx = buildCompanyContext(buildAuthContext(makeUser(['vendedor'], [link])), makeCompany(IDS.companyA))!
    expect(ctx.auth.roles.map((role) => role.slug)).toEqual(['vendedor'])
  })

  it('usuário criado pela empresa (sem perfil global) só acessa as vinculadas, com o perfil delas', () => {
    const auth = buildAuthContext(makeUser([], [vinculoComPerfis(IDS.companyA, ['gerente'])]))
    expect(auth.companyAccess).toBe('linked')
    expect(buildCompanyContext(auth, makeCompany(IDS.companyB))).toBeNull()
    expect(buildCompanyContext(auth, makeCompany(IDS.companyA))!.can('portfolios.view')).toBe(true)
  })
})

describe('perfis dados pela empresa valem só nela (ZC-26, D1)', () => {
  it('só com perfis da empresa — mesmo um clone amplo e o perfil do dono com `*` — a pessoa não abre outra empresa (404)', () => {
    const link = { ...vinculo(IDS.companyA, [IDS.branch1]), roles: [toRoleLike(makeRoleRow('diretoria', { escopos: [] })), toRoleLike(makeRoleRow('admin'))] }
    const auth = buildAuthContext(makeUser([], [link]))
    expect(auth.companyAccess).toBe('linked')
    expect(buildCompanyContext(auth, makeCompany(IDS.companyB))).toBeNull()
    const a = buildCompanyContext(auth, makeCompany(IDS.companyA))!
    expect(a.auth.isAdministrator).toBe(true)
    expect(a.can('portfolios.view')).toBe(true)
  })

  it('o perfil global sem restrição continua dando acesso a todas (regra atual)', () => {
    expect(buildAuthContext(makeUser(['admin'], [])).companyAccess).toBe('all')
  })
})

describe('perfil por empresa no "visualizar como"', () => {
  function simulateUser(real: AuthContext, subjectLinks: ReturnType<typeof vinculoComPerfis>[], subjectRoles: string[]) {
    const roles = subjectRoles.map((slug) => toRoleLike(makeRoleRow(slug)))
    return applyViewAs(real, {
      tipo: 'usuario',
      marker: { tipo: 'usuario', alvoId: 'alvo', alvoNome: 'Alvo' },
      subjectId: 'alvo',
      alvoNome: 'Alvo',
      roles,
      effective: simulatedPermissions(real.effective, roles),
      links: subjectLinks,
    })
  }

  it('simular usuário usa o perfil do alvo NA empresa, em interseção com o acesso real', () => {
    const admin = buildAuthContext(makeUser(['admin'], []))
    const ctx = simulateUser(admin, [vinculoComPerfis(IDS.companyA, ['gerente'])], ['vendedor'])
    const a = buildCompanyContext(ctx, makeCompany(IDS.companyA))!
    expect(a.can('portfolios.view')).toBe(true)
    expect(a.can('roles.edit')).toBe(false)
  })

  it('nunca amplia: o perfil da empresa do alvo fica limitado ao que o real tem NAQUELA empresa', () => {
    // Real: Vendedor global, Diretoria só na empresa A. Simulando um alvo Diretoria nas duas.
    const real = buildAuthContext(makeUser(['vendedor'], [vinculoComPerfis(IDS.companyA, ['diretoria']), vinculo(IDS.companyB, [IDS.branch1])]))
    const ctx = simulateUser(real, [vinculoComPerfis(IDS.companyA, ['diretoria']), vinculoComPerfis(IDS.companyB, ['diretoria'])], ['diretoria'])
    expect(buildCompanyContext(ctx, makeCompany(IDS.companyA))!.can('portfolios.view')).toBe(true)
    expect(buildCompanyContext(ctx, makeCompany(IDS.companyB))!.can('portfolios.view')).toBe(false)
  })
})
