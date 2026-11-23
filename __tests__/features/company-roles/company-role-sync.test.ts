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

import { ensureCompanyRoles } from '@/features/company-roles/services/company-role-bootstrap'
import { syncGlobalRoleCreated, syncGlobalRoleDeleted, syncGlobalRoleUpdated } from '@/features/company-roles/services/company-role-sync'
import { env, seedGlobalRoles } from '../../helpers/company-roles-env'

const A = 'cccccccccccccccccccccc0a'
const B = 'cccccccccccccccccccccc0b'
const OWNER_B = 'dddddddddddddddddddddd0b'

const clone = (companyId: string, globalId: string) => env.Role.rows.find((row) => row.companyId === companyId && row.origemRoleId === globalId)
const globalRow = (id: string) => env.Role.rows.find((row) => row._id === id)!

let ids: Record<string, string>

beforeEach(async () => {
  env.reset()
  ids = seedGlobalRoles()
  // A: criada pela Administração (teto = Administrador). B: o dono é Supervisor (só o Vendedor fica abaixo).
  env.Company.seed({ _id: A, criadaPor: null, perfisIniciadosEm: null, perfisIgnorados: [] }, { _id: B, criadaPor: OWNER_B, perfisIniciadosEm: null, perfisIgnorados: [] })
  env.User.seed({ _id: OWNER_B, authId: 'auth-dono-b' })
  env.assignments.set('auth-dono-b', { roles: [ids.supervisor!], extra: { empresas: [{ companyId: B, filiais: [], regionais: [] }] } })
  await ensureCompanyRoles(A)
  await ensureCompanyRoles(B)
  env.recordAudit.mockClear()
  env.publish.mockClear()
})

describe('sincronização dos clones com o global (ZC-26, D2)', () => {
  it('global alterado: o clone sincronizado segue (nome, permissões, ativo); o destacado não muda', async () => {
    env.Role.rows.find((row) => row === clone(B, ids.vendedor!))!.sincronizado = false
    Object.assign(globalRow(ids.vendedor!), { nome: 'Vendedor Externo', permissoes: ['funnel.view', 'roles.view'], ativo: false })

    expect(await syncGlobalRoleUpdated(ids.vendedor!)).toEqual({ empresas: 1, falhas: 0 })
    expect(clone(A, ids.vendedor!)).toMatchObject({ nome: 'Vendedor Externo', permissoes: ['funnel.view'], ativo: false, sincronizado: true })
    expect(clone(B, ids.vendedor!)).toMatchObject({ nome: 'Vendedor', ativo: true, sincronizado: false })
    expect(env.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ companyId: A, entidade: 'Perfil', acao: 'ATUALIZAR', depois: expect.objectContaining({ origem: 'sincronizacao' }) }))
    expect(env.publish).toHaveBeenCalledWith(expect.objectContaining({ companyId: A }))
  })

  it('a sincronização nunca altera o global', async () => {
    const before = structuredClone(globalRow(ids.gerente!))
    Object.assign(clone(A, ids.gerente!)!, { nome: 'Gerente local' })
    await syncGlobalRoleUpdated(ids.gerente!)
    expect(globalRow(ids.gerente!)).toEqual(before)
  })

  it('global novo abaixo do teto vira clone nas empresas nascidas; acima do teto ou ignorado, não', async () => {
    const [novo] = env.Role.seed({ slug: 'estagiario', nome: 'Estagiário', permissoes: ['funnel.view'], escopos: ['empresa'], ativo: true, companyId: null })
    env.hierarchy.push(novo!._id)
    expect(await syncGlobalRoleCreated(novo!._id)).toEqual({ empresas: 2, falhas: 0 })
    expect(clone(A, novo!._id)).toMatchObject({ sincronizado: true, posicaoHierarquia: 5 })

    // Diretoria nova logo abaixo do Administrador: acima do Supervisor (dono de B) — só A recebe.
    const [alto] = env.Role.seed({ slug: 'conselho', nome: 'Conselho', permissoes: ['funnel.view'], escopos: ['empresa'], ativo: true, companyId: null })
    env.hierarchy.splice(1, 0, alto!._id)
    env.Company.rows.find((row) => row._id === A)!.perfisIgnorados = [alto!._id]
    expect(await syncGlobalRoleCreated(alto!._id)).toEqual({ empresas: 0, falhas: 0 })
    expect(clone(A, alto!._id)).toBeUndefined()
    expect(clone(B, alto!._id)).toBeUndefined()
  })

  it('global novo com o slug de um perfil próprio da empresa: o clone nasce com sufixo, sem contar falha (F4)', async () => {
    env.Role.seed({ companyId: A, slug: 'estagiario', nome: 'Estagiário', permissoes: [], escopos: ['empresa'], ativo: true, origemRoleId: null, sincronizado: false, posicaoHierarquia: 9 })
    const [novo] = env.Role.seed({ slug: 'estagiario', nome: 'Estagiário', permissoes: ['funnel.view'], escopos: ['empresa'], ativo: true, companyId: null })
    env.hierarchy.push(novo!._id)
    expect(await syncGlobalRoleCreated(novo!._id)).toEqual({ empresas: 2, falhas: 0 })
    expect(clone(A, novo!._id)).toMatchObject({ slug: 'estagiario-global', sincronizado: true })
    expect(clone(B, novo!._id)).toMatchObject({ slug: 'estagiario' })
  })

  it('corrida (chave já existe ao inserir) não conta como falha da sincronização', async () => {
    const [novo] = env.Role.seed({ slug: 'estagiario', nome: 'Estagiário', permissoes: ['funnel.view'], escopos: ['empresa'], ativo: true, companyId: null })
    env.hierarchy.push(novo!._id)
    const insertMany = vi.spyOn(env.Role, 'insertMany').mockRejectedValue(Object.assign(new Error('E11000'), { code: 11000 }))
    try {
      expect(await syncGlobalRoleCreated(novo!._id)).toEqual({ empresas: 0, falhas: 0 })
    } finally {
      insertMany.mockRestore()
    }
  })

  it('global excluído: os clones sincronizados se destacam e continuam existindo', async () => {
    expect(await syncGlobalRoleDeleted(ids.vendedor!)).toEqual({ empresas: 2, falhas: 0 })
    expect(clone(A, ids.vendedor!)).toMatchObject({ sincronizado: false })
    expect(clone(B, ids.vendedor!)).toMatchObject({ sincronizado: false })
  })
})
