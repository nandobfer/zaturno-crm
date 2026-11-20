import { describe, expect, it, vi } from 'vitest'
import { expandPermissions, simulatedPermissions, toRoleLike } from '@nandobfer/perfix'
import { applyViewAs, buildAuthContext, buildCompanyContext, type AuthContext } from '@/lib/auth/context'
import { isChannelAuthorized, type ChannelAuthDeps } from '@/lib/pusher/channel-auth'
import { IDS, makeCompany, makeRoleRow, makeUser, vinculo } from '../../helpers/auth'

const admin = buildAuthContext(makeUser(['admin'], [vinculo(IDS.companyA), vinculo(IDS.companyB)]))

function simulateRole(real: AuthContext, slug: string, filial: { id: string; companyId: string } | null = null, overrides: Record<string, unknown> = {}) {
  const role = toRoleLike(makeRoleRow(slug, overrides))
  return applyViewAs(real, {
    tipo: 'cargo',
    marker: { tipo: 'cargo', alvoId: role.id, alvoNome: role.nome },
    subjectId: real.userId,
    alvoNome: role.nome,
    roles: [role],
    effective: simulatedPermissions(real.effective, [role]),
    filial: filial ? { ...filial, nome: 'Filial Centro' } : null,
  })
}

describe('visualizar como — contexto efetivo', () => {
  it('simular cargo restrito por empresa usa as empresas vinculadas ao administrador (nunca amplia)', () => {
    const real = buildAuthContext(makeUser(['admin'], [vinculo(IDS.companyA)]))
    const ctx = simulateRole(real, 'diretoria')
    expect(ctx.companyAccess).toBe('linked')
    expect(buildCompanyContext(ctx, makeCompany(IDS.companyA))).not.toBeNull()
    expect(buildCompanyContext(ctx, makeCompany(IDS.companyB))).toBeNull()
  })

  it('cargo restrito por filial: só a filial escolhida, e só na empresa dela (outra empresa = escopo vazio)', async () => {
    const ctx = simulateRole(admin, 'gerente', { id: IDS.branch1, companyId: IDS.companyA })
    const a = buildCompanyContext(ctx, makeCompany(IDS.companyA))!
    const b = buildCompanyContext(ctx, makeCompany(IDS.companyB))!
    expect(a.filialIds).toEqual([IDS.branch1])
    expect(b.filialIds).toEqual([])
    expect(await b.scope('funnel.view')).toMatchObject({ allowed: true, dimensions: { filial: { kind: 'values', values: [] } } })
  })

  it('cargo restrito por carteira: "itens próprios" são os do administrador', async () => {
    const ctx = simulateRole(admin, 'vendedor', { id: IDS.branch1, companyId: IDS.companyA })
    const scope = await buildCompanyContext(ctx, makeCompany(IDS.companyA))!.scope('funnel.view')
    expect(scope).toMatchObject({ dimensions: { carteira: { kind: 'values', values: [IDS.user, null] } } })
    expect(ctx.userId).toBe(IDS.user)
    expect(ctx.can('roles.edit')).toBe(false)
  })

  it('perfil sem permissão de ver: escopo negado mesmo para o administrador real', async () => {
    const ctx = simulateRole(admin, 'custom', null, { permissoes: [], escopos: [] })
    expect(await buildCompanyContext(ctx, makeCompany(IDS.companyA))!.scope('funnel.view')).toEqual({ allowed: false })
  })

  it('simular o próprio Administrador equivale ao acesso real', () => {
    const ctx = simulateRole(admin, 'admin')
    expect(ctx.isAdministrator).toBe(true)
    expect(ctx.companyAccess).toBe('all')
  })

  it('tempo real: canal da filial simulada liberado, canal de outra filial e "-all" negados; canal pessoal continua do administrador', async () => {
    const ctx = simulateRole(admin, 'gerente', { id: IDS.branch1, companyId: IDS.companyA })
    const deps: ChannelAuthDeps = {
      companyContextById: async (auth, companyId) => buildCompanyContext(auth, makeCompany(companyId)),
      canAccessConversation: vi.fn(async () => true),
    }
    expect(await isChannelAuthorized(ctx, `private-company-${IDS.companyA}-branch-${IDS.branch1}`, deps)).toBe(true)
    expect(await isChannelAuthorized(ctx, `private-company-${IDS.companyA}-branch-${IDS.branch2}`, deps)).toBe(false)
    expect(await isChannelAuthorized(ctx, `private-company-${IDS.companyA}-all`, deps)).toBe(false)
    expect(await isChannelAuthorized(ctx, `private-user-${IDS.user}`, deps)).toBe(true)
    expect(await isChannelAuthorized(admin, `private-company-${IDS.companyA}-all`, deps)).toBe(true)
  })

  it('sem simulação, o contexto continua igual ao real', () => {
    expect(admin.viewAs).toBeNull()
    expect(admin.real).toBeNull()
    expect(admin.subjectId).toBe(admin.userId)
    expect(expandPermissions(admin.roles).has('*')).toBe(true)
  })
})
