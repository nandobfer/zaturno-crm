import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/Role', async () => ({ Role: (await import('../../helpers/company-roles-env')).env.Role }))
vi.mock('@/lib/db/models/Company', async () => ({ Company: (await import('../../helpers/company-roles-env')).env.Company }))
vi.mock('@/lib/db/models/User', async () => ({ User: (await import('../../helpers/company-roles-env')).env.User }))
vi.mock('@/lib/db/models/RoleHierarchy', async () => ({ comPosicao: (await import('../../helpers/company-roles-env')).comPosicao }))
vi.mock('@/lib/audit/record', async () => ({ recordAudit: (await import('../../helpers/company-roles-env')).env.recordAudit }))
vi.mock('@/lib/pusher/channels', async () => ({ publishCompanyEvent: (await import('../../helpers/company-roles-env')).env.publish }))
vi.mock('@/features/users/services/account-admin', async () => (await import('../../helpers/company-roles-env')).accountAdminMock())
vi.mock('@/features/users/services/company-members', () => ({ forgetCompanyMembersCache: vi.fn() }))

import { getBootstrapRolePermissions } from '@/lib/permissions/bootstrap-roles'
import { buildAuthContext, buildCompanyContext } from '@/lib/auth/context'
import {
  createCompanyRole,
  companyRoleOptionIds,
  deleteCompanyRole,
  getCompanyRole,
  listCompanyRoleOptions,
  listCompanyRoles,
  reorderCompanyRoles,
  restoreCompanyRole,
  updateCompanyRole,
} from '@/features/company-roles/services/company-role-service'
import { ensureCompanyRoles } from '@/features/company-roles/services/company-role-bootstrap'
import { IDS, makeCompany, makeRoleRow, makeUser, vinculo } from '../../helpers/auth'
import { env, seedGlobalRoles } from '../../helpers/company-roles-env'

const A = IDS.companyA
const B = IDS.companyB
const EDIT_KEYS = ['company.roles.view', 'company.roles.edit']

let ids: Record<string, string>

/** Quem edita: Gerente (posição 2) com as chaves dos perfis da empresa. */
function gerenteCtx(companyId: string = A, extra: string[] = []) {
  const role = makeRoleRow('gerente', { _id: 'f00000000000000000000001', posicao: 2, permissoes: [...getBootstrapRolePermissions('gerente'), ...EDIT_KEYS, ...extra] })
  return buildCompanyContext(buildAuthContext(makeUser([], [vinculo(companyId, [IDS.branch1])], { cargos: [role] })), makeCompany(companyId))!
}

const companyClone = (companyId: string, slug: string) => env.Role.rows.find((row) => row.companyId === companyId && row.slug === slug)!

const OWNER = 'dddddddddddddddddddddd01'

/** Contexto do Gerente numa empresa cujo dono é `OWNER` (o perfil do dono vem do vínculo dele, semeado à parte). */
function ownerCtx(companyId: string = A, extra: string[] = []) {
  const role = makeRoleRow('gerente', { _id: 'f00000000000000000000001', posicao: 2, permissoes: [...getBootstrapRolePermissions('gerente'), ...EDIT_KEYS, ...extra] })
  return buildCompanyContext(buildAuthContext(makeUser([], [vinculo(companyId, [IDS.branch1])], { cargos: [role] })), makeCompany(companyId, { criadaPor: OWNER }))!
}

/** Vínculo do dono: `localRoles` são os perfis DESTA empresa; `globalRoles`, os globais da atribuição. */
function seedOwner(companyId: string, localRoles: string[], globalRoles: string[] = []) {
  env.User.seed({ _id: OWNER, authId: 'auth-dono' })
  env.assignments.set('auth-dono', { roles: globalRoles, extra: { empresas: [{ companyId, filiais: [], regionais: [], cargos: localRoles }] } })
}

/** Administrador global (coringa): enxerga e edita qualquer perfil da empresa, inclusive acima do dono. */
function adminCtx(companyId: string = A) {
  const role = makeRoleRow('admin', { _id: 'f00000000000000000000009' })
  return buildCompanyContext(buildAuthContext(makeUser([], [vinculo(companyId, [IDS.branch1])], { cargos: [role] })), makeCompany(companyId, { criadaPor: OWNER }))!
}

beforeEach(async () => {
  env.reset()
  ids = seedGlobalRoles()
  env.Company.seed({ _id: A, criadaPor: null, perfisIniciadosEm: null, perfisIgnorados: [] }, { _id: B, criadaPor: null, perfisIniciadosEm: null, perfisIgnorados: [] })
  await ensureCompanyRoles(A)
  await ensureCompanyRoles(B)
  env.recordAudit.mockClear()
})

describe('lista e detalhe dos perfis da empresa (ZC-26)', () => {
  it('o perfil do dono vem no topo, só leitura; depois os da empresa na ordem (= hierarquia) dela', async () => {
    const { roles } = await listCompanyRoles(gerenteCtx())
    expect(roles.map((role) => [role.slug, role.origem])).toEqual([
      ['admin', 'dono'],
      ['diretoria', 'sincronizado'],
      ['gerente', 'sincronizado'],
      ['supervisor', 'sincronizado'],
      ['vendedor', 'sincronizado'],
    ])
    // P2: só os ABAIXO de quem edita são editáveis.
    expect(roles.map((role) => role.somenteLeitura)).toEqual([true, true, true, false, false])
  })

  it('membros contam só os vínculos DESTA empresa (D4)', async () => {
    const vendedorA = companyClone(A, 'vendedor')._id
    env.assignments.set('auth-ana', { roles: [], extra: { empresas: [{ companyId: A, filiais: [], regionais: [], cargos: [vendedorA] }] } })
    env.assignments.set('auth-bia', { roles: [], extra: { empresas: [{ companyId: B, filiais: [], regionais: [], cargos: [vendedorA] }] } })
    const { roles } = await listCompanyRoles(gerenteCtx())
    expect(roles.find((role) => role.slug === 'vendedor')!.usuariosCount).toBe(1)
  })

  it('perfil de outra empresa ou global pela rota da empresa \u2192 404; o do dono abre em leitura', async () => {
    await expect(getCompanyRole(gerenteCtx(), companyClone(B, 'vendedor')._id)).rejects.toMatchObject({ status: 404 })
    await expect(getCompanyRole(gerenteCtx(), ids.vendedor!)).rejects.toMatchObject({ status: 404 })
    expect(await getCompanyRole(gerenteCtx(), ids.admin!)).toMatchObject({ origem: 'dono', somenteLeitura: true, permissoes: ['*'] })
  })
})

describe('criar, editar, excluir e reordenar', () => {
  // Quem cria (Gerente) restringe empresa + filial: o perfil novo precisa restringir as duas (F7).
  const novo = { nome: 'Atendente', descricao: '', cor: 'cinza', permissoes: ['funnel.view'], escopos: ['empresa', 'filial'], ativo: true }

  it('cria na empresa, no fim da hierarquia; o mesmo nome em outra empresa n\u00e3o conflita', async () => {
    const dto = await createCompanyRole(gerenteCtx(), novo)
    expect(dto).toMatchObject({ origem: 'empresa', somenteLeitura: false, escopos: ['empresa', 'filial'] })
    expect(dto.posicao).toBeGreaterThan(companyClone(A, 'vendedor').posicaoHierarquia as number)
    await expect(createCompanyRole(gerenteCtx(), novo)).rejects.toMatchObject({ status: 409, code: 'ROLE_EXISTS' })
    await expect(createCompanyRole(gerenteCtx(B), novo)).resolves.toMatchObject({ slug: 'atendente' })
    expect(env.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ companyId: A, entidade: 'Perfil', acao: 'CRIAR' }))
  })

  it('n\u00e3o concede o que n\u00e3o tem (403 UNGRANTABLE) nem Administra\u00e7\u00e3o/Integra\u00e7\u00f5es (400), mesmo pela API', async () => {
    await expect(createCompanyRole(gerenteCtx(), { ...novo, permissoes: ['settings.datasources.manage'] })).rejects.toMatchObject({ status: 403, code: 'UNGRANTABLE' })
    await expect(createCompanyRole(gerenteCtx(), { ...novo, permissoes: ['users.view'] })).rejects.toMatchObject({ status: 400, code: 'FORBIDDEN_PERMISSION_MODULE' })
    await expect(createCompanyRole(gerenteCtx(), { ...novo, permissoes: ['*'] })).rejects.toMatchObject({ status: 400, code: 'FORBIDDEN_PERMISSION_MODULE' })
  })

  it('editar um clone sincronizado o DESTACA; as chaves que quem edita n\u00e3o tem s\u00e3o mantidas (P3)', async () => {
    const vendedor = companyClone(A, 'vendedor')
    vendedor.permissoes = [...(vendedor.permissoes as string[]), 'settings.datasources.view']
    const dto = await updateCompanyRole(gerenteCtx(), vendedor._id, { nome: 'Vendedor Interno', permissoes: vendedor.permissoes })
    expect(dto).toMatchObject({ nome: 'Vendedor Interno', origem: 'empresa' })
    expect(companyClone(A, 'vendedor').permissoes).toContain('settings.datasources.view')
    expect(env.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ acao: 'ATUALIZAR', depois: expect.objectContaining({ sincronizado: false }) }))
    // Acrescentar o que n\u00e3o tem continua recusado.
    await expect(updateCompanyRole(gerenteCtx(), vendedor._id, { permissoes: [...(vendedor.permissoes as string[]), 'settings.dashboards.edit'] })).rejects.toMatchObject({ code: 'UNGRANTABLE' })
  })

  it('escopo de dados: ninguém tira do perfil uma restrição que tem (403 SCOPE_ESCALATION); a que o perfil não tinha pode ficar de fora', async () => {
    await expect(createCompanyRole(gerenteCtx(), { ...novo, escopos: ['empresa'] })).rejects.toMatchObject({ status: 403, code: 'SCOPE_ESCALATION', details: ['filial'] })
    const vendedor = companyClone(A, 'vendedor')
    await expect(updateCompanyRole(gerenteCtx(), vendedor._id, { escopos: ['empresa', 'carteira'] })).rejects.toMatchObject({ status: 403, code: 'SCOPE_ESCALATION' })
    // Carteira o Gerente não restringe: tirar é permitido.
    await expect(updateCompanyRole(gerenteCtx(), vendedor._id, { escopos: ['empresa', 'filial'] })).resolves.toMatchObject({ escopos: ['empresa', 'filial'] })
    // Perfil sem a restrição de filial (ex.: veio assim do global) pode continuar sem ela ao ser editado.
    const supervisor = companyClone(A, 'supervisor')
    supervisor.escopos = ['empresa']
    await expect(updateCompanyRole(gerenteCtx(), supervisor._id, { nome: 'Supervisor Geral', escopos: ['empresa'] })).resolves.toMatchObject({ nome: 'Supervisor Geral' })
  })

  it('sem mudan\u00e7a real n\u00e3o grava nem destaca', async () => {
    const vendedor = companyClone(A, 'vendedor')
    await updateCompanyRole(gerenteCtx(), vendedor._id, { nome: vendedor.nome })
    expect(companyClone(A, 'vendedor').sincronizado).toBe(true)
    expect(env.recordAudit).not.toHaveBeenCalled()
  })

  it('P2 e dono: perfil do mesmo n\u00edvel \u2192 403 HIERARCHY; perfil do dono \u2192 403 OWNER_ROLE_READ_ONLY; de outra empresa \u2192 404', async () => {
    await expect(updateCompanyRole(gerenteCtx(), companyClone(A, 'gerente')._id, { nome: 'X' })).rejects.toMatchObject({ status: 403, code: 'HIERARCHY' })
    await expect(updateCompanyRole(gerenteCtx(), ids.admin!, { nome: 'X' })).rejects.toMatchObject({ status: 403, code: 'OWNER_ROLE_READ_ONLY' })
    await expect(deleteCompanyRole(gerenteCtx(), ids.admin!)).rejects.toMatchObject({ status: 403, code: 'OWNER_ROLE_READ_ONLY' })
    await expect(updateCompanyRole(gerenteCtx(), companyClone(B, 'vendedor')._id, { nome: 'X' })).rejects.toMatchObject({ status: 404 })
  })

  it('excluir: com membros DESTA empresa \u2192 409; s\u00f3 de outra empresa n\u00e3o conta; clone exclu\u00eddo entra nos ignorados', async () => {
    const vendedor = companyClone(A, 'vendedor')
    env.assignments.set('auth-ana', { roles: [], extra: { empresas: [{ companyId: A, filiais: [], regionais: [], cargos: [vendedor._id] }] } })
    await expect(deleteCompanyRole(gerenteCtx(), vendedor._id)).rejects.toMatchObject({ status: 409, code: 'ROLE_HAS_MEMBERS' })
    env.assignments.set('auth-ana', { roles: [], extra: { empresas: [{ companyId: B, filiais: [], regionais: [], cargos: [vendedor._id] }] } })
    await deleteCompanyRole(gerenteCtx(), vendedor._id)
    expect(env.Role.rows.some((row) => row._id === vendedor._id)).toBe(false)
    expect(env.Company.rows.find((row) => row._id === A)!.perfisIgnorados).toContain(ids.vendedor)
    expect(env.Role.rows.some((row) => row._id === ids.vendedor)).toBe(true)
  })

  it('reordenar troca as posi\u00e7\u00f5es entre os perfis enviados; mexer em perfil do mesmo n\u00edvel \u2192 403', async () => {
    const supervisor = companyClone(A, 'supervisor')
    const vendedor = companyClone(A, 'vendedor')
    const [pSup, pVen] = [supervisor.posicaoHierarquia, vendedor.posicaoHierarquia]
    expect(await reorderCompanyRoles(gerenteCtx(), [vendedor._id, supervisor._id])).toEqual({ alterados: 2 })
    expect(companyClone(A, 'vendedor').posicaoHierarquia).toBe(pSup)
    expect(companyClone(A, 'supervisor').posicaoHierarquia).toBe(pVen)
    await expect(reorderCompanyRoles(gerenteCtx(), [vendedor._id, companyClone(A, 'gerente')._id])).rejects.toMatchObject({ status: 403, code: 'HIERARCHY' })
    await expect(reorderCompanyRoles(gerenteCtx(), [ids.admin!, vendedor._id])).rejects.toMatchObject({ code: 'OWNER_ROLE_READ_ONLY' })
  })

  it('"Restaurar do global" volta o conte\u00fado do original e a sincroniza\u00e7\u00e3o', async () => {
    const vendedor = companyClone(A, 'vendedor')
    await updateCompanyRole(gerenteCtx(), vendedor._id, { nome: 'Outro nome' })
    const dto = await restoreCompanyRole(gerenteCtx(), vendedor._id)
    expect(dto).toMatchObject({ nome: 'Vendedor', origem: 'sincronizado' })
    const criado = await createCompanyRole(gerenteCtx(), { ...novo, nome: 'Sem origem' })
    await expect(restoreCompanyRole(gerenteCtx(), criado._id)).rejects.toMatchObject({ status: 409, code: 'ORIGIN_MISSING' })
  })

  it('"Restaurar do global" não concede por tabela o que quem restaura não tem (403 UNGRANTABLE / SCOPE_ESCALATION)', async () => {
    const vendedor = companyClone(A, 'vendedor')
    await updateCompanyRole(gerenteCtx(), vendedor._id, { nome: 'Destacado' })
    const global = env.Role.rows.find((row) => row._id === ids.vendedor)!
    global.permissoes = [...(global.permissoes as string[]), 'settings.datasources.manage']
    await expect(restoreCompanyRole(gerenteCtx(), vendedor._id)).rejects.toMatchObject({ status: 403, code: 'UNGRANTABLE' })
    expect(companyClone(A, 'vendedor')).toMatchObject({ nome: 'Destacado', sincronizado: false })
    // Com a chave, restaura normalmente.
    await expect(restoreCompanyRole(gerenteCtx(A, ['settings.datasources.manage']), vendedor._id)).resolves.toMatchObject({ origem: 'sincronizado' })
    // Global sem a restrição de filial: restaurar tiraria a restrição que o Gerente tem.
    await updateCompanyRole(gerenteCtx(A, ['settings.datasources.manage']), vendedor._id, { nome: 'Destacado de novo' })
    global.escopos = ['empresa']
    await expect(restoreCompanyRole(gerenteCtx(A, ['settings.datasources.manage']), vendedor._id)).rejects.toMatchObject({ code: 'SCOPE_ESCALATION' })
  })
})

describe('op\u00e7\u00f5es da tela Usu\u00e1rios da empresa', () => {
  it('s\u00e3o os perfis ATIVOS da empresa + o do dono, com o bloqueio da hierarquia de quem atribui', async () => {
    companyClone(A, 'diretoria').ativo = false
    const options = await listCompanyRoleOptions(gerenteCtx())
    expect(options.map((option) => option.id)).toEqual([ids.admin, ...['gerente', 'supervisor', 'vendedor'].map((slug) => companyClone(A, slug)._id)])
    expect(options.find((option) => option.id === ids.admin)).toMatchObject({ bloqueado: true, motivo: 'hierarquia' })
    expect(options.find((option) => option.id === companyClone(A, 'vendedor')._id)).toMatchObject({ bloqueado: false })
    expect(options.some((option) => option.id === ids.vendedor)).toBe(false)
  })
})

describe('perfil de referência do dono (D3)', () => {
  it('dono com perfil da empresa: ele é o topo (uma vez), o global não aparece e nada fica acima dele', async () => {
    const diretoria = companyClone(A, 'diretoria')
    seedOwner(A, [diretoria._id], [ids.admin!])

    const { roles, total } = await listCompanyRoles(ownerCtx())
    expect(roles.map((role) => [role.slug, role.origem])).toEqual([
      ['diretoria', 'dono'],
      ['gerente', 'sincronizado'],
      ['supervisor', 'sincronizado'],
      ['vendedor', 'sincronizado'],
    ])
    expect(roles[0]).toMatchObject({ _id: diretoria._id, somenteLeitura: true })
    expect(roles.filter((role) => role._id === diretoria._id)).toHaveLength(1)
    expect(roles.some((role) => role.slug === 'admin')).toBe(false)
    expect(total).toBe(roles.length)
    expect(await getCompanyRole(ownerCtx(), diretoria._id)).toMatchObject({ origem: 'dono', somenteLeitura: true })
  })

  it('perfil no mesmo nível ou acima do dono não aparece na lista, no detalhe nem nas opções', async () => {
    const diretoria = companyClone(A, 'diretoria')
    seedOwner(A, [diretoria._id])
    const acima = env.Role.seed({ companyId: A, slug: 'conselho', nome: 'Conselho', permissoes: ['funnel.view'], escopos: ['empresa'], ativo: true, origemRoleId: null, sincronizado: false, posicaoHierarquia: 0 })[0]!
    const mesmoNivel = env.Role.seed({ companyId: A, slug: 'vice', nome: 'Vice', permissoes: ['funnel.view'], escopos: ['empresa'], ativo: true, origemRoleId: null, sincronizado: false, posicaoHierarquia: 1 })[0]!

    const { roles } = await listCompanyRoles(ownerCtx())
    expect(roles.map((role) => role.slug)).toEqual(['diretoria', 'gerente', 'supervisor', 'vendedor'])
    await expect(getCompanyRole(ownerCtx(), acima._id)).rejects.toMatchObject({ status: 404, code: 'ROLE_NOT_FOUND' })
    await expect(getCompanyRole(ownerCtx(), mesmoNivel._id)).rejects.toMatchObject({ status: 404, code: 'ROLE_NOT_FOUND' })

    const options = await listCompanyRoleOptions(ownerCtx())
    expect(options.map((option) => option.id)).toEqual([diretoria._id, ...['gerente', 'supervisor', 'vendedor'].map((slug) => companyClone(A, slug)._id)])
    expect(new Set(options.map((option) => option.id)).size).toBe(options.length)

    const allowed = await companyRoleOptionIds(ownerCtx())
    expect(allowed.has(acima._id)).toBe(false)
    expect(allowed.has(mesmoNivel._id)).toBe(false)
    expect(allowed.has(diretoria._id)).toBe(true)
  })

  it('dono só com perfil global: o topo é o global e o perfil da empresa do mesmo nível fica de fora', async () => {
    seedOwner(A, [], [ids.gerente!])

    const { roles } = await listCompanyRoles(ownerCtx())
    expect(roles.map((role) => [role.slug, role.origem])).toEqual([
      ['gerente', 'dono'],
      ['supervisor', 'sincronizado'],
      ['vendedor', 'sincronizado'],
    ])
    expect(roles[0]).toMatchObject({ _id: ids.gerente, somenteLeitura: true })
    expect(roles.some((role) => role._id === companyClone(A, 'gerente')._id)).toBe(false)
    expect(roles.some((role) => role.slug === 'diretoria')).toBe(false)
  })

  it('o perfil do dono da empresa é só leitura para quem está acima dele (editar, excluir e reordenar)', async () => {
    const diretoria = companyClone(A, 'diretoria')
    seedOwner(A, [diretoria._id])

    await expect(updateCompanyRole(adminCtx(), diretoria._id, { nome: 'Outro nome' })).rejects.toMatchObject({ status: 403, code: 'OWNER_ROLE_READ_ONLY' })
    await expect(deleteCompanyRole(adminCtx(), diretoria._id)).rejects.toMatchObject({ status: 403, code: 'OWNER_ROLE_READ_ONLY' })
    await expect(reorderCompanyRoles(adminCtx(), [diretoria._id, companyClone(A, 'gerente')._id])).rejects.toMatchObject({ status: 403, code: 'OWNER_ROLE_READ_ONLY' })
    expect(companyClone(A, 'diretoria').nome).toBe(diretoria.nome)
    expect(env.Role.rows.some((row) => row._id === diretoria._id)).toBe(true)
  })

  it('quem está acima do dono ainda edita o perfil que a leitura esconde e recebe o que foi salvo', async () => {
    const diretoria = companyClone(A, 'diretoria')
    seedOwner(A, [diretoria._id])
    const acima = env.Role.seed({ companyId: A, slug: 'conselho', nome: 'Conselho', permissoes: ['funnel.view'], escopos: ['empresa'], ativo: true, origemRoleId: null, sincronizado: false, posicaoHierarquia: 0 })[0]!

    await expect(getCompanyRole(adminCtx(), acima._id)).rejects.toMatchObject({ status: 404, code: 'ROLE_NOT_FOUND' })
    expect(await updateCompanyRole(adminCtx(), acima._id, { nome: 'Conselho Geral' })).toMatchObject({ _id: acima._id, nome: 'Conselho Geral' })
  })
})
