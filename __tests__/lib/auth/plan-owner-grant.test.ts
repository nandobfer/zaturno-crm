import { describe, expect, it } from 'vitest'
import { toRoleLike } from '@nandobfer/perfix'
import { applyViewAs, buildAuthContext, buildCompanyContext } from '@/lib/auth/context'
import { isChannelAuthorized, type ChannelAuthDeps } from '@/lib/pusher/channel-auth'
import { IDS, makeCompany, makeRoleRow, makeUser, vinculo } from '../../helpers/auth'

/** Perfil sem nada do plano (o autocadastro pode ter dado um perfil padrão sem `company_plan.*`). */
const semPlano = makeRoleRow('perfil-sem-plano', { permissoes: ['clients.view'], escopos: [{ escopo: 'empresa', restringe: true }] })
const user = (cargos = [semPlano]) => buildAuthContext(makeUser([], [vinculo(IDS.companyA, [IDS.branch1]), vinculo(IDS.companyB, [IDS.branch1])], { cargos }))

describe('D24: quem criou a empresa no autocadastro sempre gerencia o plano dela (ZC-23)', () => {
  it('o criador tem company_plan.view e company_plan.manage SÓ naquela empresa', () => {
    const own = buildCompanyContext(user(), makeCompany(IDS.companyA, { criadaPor: IDS.user }))!
    expect(own.can('company_plan.view')).toBe(true)
    expect(own.can('company_plan.manage')).toBe(true)
    // A concessão não traz nenhuma outra permissão.
    expect(own.can('companies.edit')).toBe(false)
    const other = buildCompanyContext(user(), makeCompany(IDS.companyB, { criadaPor: 'cccccccccccccccccccccccc' }))!
    expect(other.can('company_plan.manage')).toBe(false)
  })

  it('empresa criada pela administração (sem criadaPor) não concede nada', () => {
    const ctx = buildCompanyContext(user(), makeCompany(IDS.companyA))!
    expect(ctx.can('company_plan.view')).toBe(false)
  })

  it('vale também com perfil por empresa (ZC-17), que substitui os globais dentro da empresa', () => {
    const linkRole = toRoleLike(makeRoleRow('perfil-empresa', { permissoes: ['clients.view'], escopos: [{ escopo: 'empresa', restringe: true }] }))
    const auth = buildAuthContext(makeUser(['diretoria'], [{ ...vinculo(IDS.companyA, [IDS.branch1]), roles: [linkRole] }]))
    const ctx = buildCompanyContext(auth, makeCompany(IDS.companyA, { criadaPor: IDS.user }))!
    expect(ctx.can('company_plan.manage')).toBe(true)
  })

  it('"visualizar como" nunca amplia: a concessão do alvo só entra se o real também tiver a chave na empresa', () => {
    const CRIADOR = 'cccccccccccccccccccccccc'
    const company = makeCompany(IDS.companyA, { criadaPor: CRIADOR })
    const simulate = (realRoles: ReturnType<typeof makeRoleRow>[]) => {
      const real = buildAuthContext(makeUser([], [vinculo(IDS.companyA, [IDS.branch1])], { cargos: realRoles }))
      const simulated = applyViewAs(real, {
        tipo: 'usuario',
        marker: { tipo: 'usuario', alvoId: CRIADOR, alvoNome: 'Criador' } as never,
        subjectId: CRIADOR,
        alvoNome: 'Criador',
        roles: [toRoleLike(semPlano)],
        effective: new Set(['clients.view']),
        links: [vinculo(IDS.companyA, [IDS.branch1])],
      })
      return buildCompanyContext(simulated, company)!
    }
    // Quem simula não gerencia o plano: o alvo (criador) também não aparece gerenciando.
    expect(simulate([semPlano]).can('company_plan.manage')).toBe(false)
    // Quem simula gerencia: a concessão do alvo aparece.
    const comPlano = makeRoleRow('perfil-plano', { permissoes: ['clients.view', 'company_plan.view', 'company_plan.manage'], escopos: [{ escopo: 'empresa', restringe: true }] })
    expect(simulate([comPlano]).can('company_plan.manage')).toBe(true)
  })

  it('canal em tempo real da empresa: o criador assina pelo D24; o canal usa as permissões DENTRO da empresa (ZC-17)', async () => {
    const deps = (criadaPor: string | null): ChannelAuthDeps => ({
      companyContextById: async (auth, companyId) => buildCompanyContext(auth, makeCompany(companyId, { criadaPor })),
      canAccessConversation: async () => true,
    })
    const channel = `private-company-${IDS.companyA}-all`
    const noResource = makeRoleRow('perfil-cadastros', { permissoes: ['company.data.view'], escopos: [{ escopo: 'empresa', restringe: true }] })
    expect(await isChannelAuthorized(user([noResource]), channel, deps(null))).toBe(false)
    expect(await isChannelAuthorized(user([noResource]), channel, deps(IDS.user))).toBe(true)
    // Perfil global com recursos, mas o perfil DESTA empresa sem nenhum: o canal da empresa fica fechado.
    const linkRole = toRoleLike(noResource)
    const global = buildAuthContext(makeUser(['diretoria'], [{ ...vinculo(IDS.companyA, [IDS.branch1]), roles: [linkRole] }]))
    expect(global.canAny(['funnel.view'])).toBe(true)
    expect(await isChannelAuthorized(global, channel, deps(null))).toBe(false)
  })
})
