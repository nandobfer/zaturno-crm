import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { aplicarPosicoes, toRoleLike } from '@nandobfer/perfix'

/**
 * Perfis (T095): rotas `/api/roles/**` + `role-service` reais sobre um banco em memória.
 * Membros vêm da atribuição (`users.atribuicao`) via `listUsers`/`updateUser`, mockados.
 */

type Row = Record<string, unknown> & { _id: string; slug: string; nome: string; permissoes: string[]; escopos?: string[]; ativo: boolean }

const db = vi.hoisted(() => ({
  roles: new Map<string, Record<string, unknown>>(),
  ordem: [] as string[],
  seq: 0,
}))

const mocks = vi.hoisted(() => ({
  getAuthContext: vi.fn(),
  listUsers: vi.fn(),
  updateUser: vi.fn(),
  recordAudit: vi.fn(),
  removeRoleFromCourses: vi.fn().mockResolvedValue(0),
  sync: {
    syncGlobalRoleCreated: vi.fn().mockResolvedValue({ empresas: 0, falhas: 0 }),
    syncGlobalRoleUpdated: vi.fn().mockResolvedValue({ empresas: 0, falhas: 0 }),
    syncGlobalRoleDeleted: vi.fn().mockResolvedValue({ empresas: 0, falhas: 0 }),
  },
}))

vi.mock('@/lib/auth/server', () => ({ getAuthContext: mocks.getAuthContext }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn().mockResolvedValue(undefined) }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/db/plugins/audit.plugin', () => ({ createAuditContext: (authId: string) => ({ authId }) }))
vi.mock('@/lib/db/models/User', () => ({ User: { find: () => ({ lean: async () => [] }) } }))
vi.mock('@/features/learning/services/course-access-service', () => ({ removeRoleFromCourses: mocks.removeRoleFromCourses }))
vi.mock('@/features/users/services/user-admin-service', () => ({ listUsers: mocks.listUsers, updateUser: mocks.updateUser }))
// ZC-26: a sincronização dos perfis das empresas tem teste próprio; aqui só o ENCAIXE no serviço global.
vi.mock('@/features/company-roles/services/company-role-sync', () => mocks.sync)

vi.mock('@/lib/db/models/Role', () => {
  const matches = (row: Record<string, unknown>, filter: Record<string, unknown>) => {
    const byId = filter._id as string | { $in?: string[] } | undefined
    if (typeof byId === 'string' && String(row._id) !== byId) return false
    if (byId && typeof byId === 'object' && byId.$in && !byId.$in.includes(String(row._id))) return false
    if (filter.slug !== undefined && row.slug !== filter.slug) return false
    // ZC-26: `companyId: null` = só perfis globais.
    if ('companyId' in filter && (filter.companyId === null ? Boolean(row.companyId) : String(row.companyId) !== String(filter.companyId))) return false
    if (filter.ativo !== undefined && row.ativo !== filter.ativo) return false
    const or = filter.$or as Array<Record<string, { $regex: string }>> | undefined
    if (or && !or.some((cond) => Object.entries(cond).some(([key, value]) => new RegExp(value.$regex, 'i').test(String(row[key] ?? ''))))) return false
    return true
  }

  class FakeRole {
    [key: string]: unknown
    constructor(data: Record<string, unknown>) {
      Object.assign(this, data)
      if (!this._id) this._id = (++db.seq).toString(16).padStart(24, 'c')
    }
    set() {}
    async save() {
      db.roles.set(String(this._id), this.toObject())
    }
    async deleteOne() {
      db.roles.delete(String(this._id))
    }
    toObject() {
      return { ...this }
    }
    static find(filter: Record<string, unknown> = {}) {
      return { lean: async () => [...db.roles.values()].filter((row) => matches(row, filter)).map((row) => ({ ...row })) }
    }
    static findOne(filter: Record<string, unknown>) {
      const found = () => [...db.roles.values()].find((row) => matches(row, filter)) ?? null
      return {
        lean: async () => found(),
        then: (ok: (value: FakeRole | null) => unknown, fail?: (error: unknown) => unknown) =>
          Promise.resolve(found()).then((row) => (row ? new FakeRole({ ...row }) : null)).then(ok, fail),
      }
    }
    static async findById(id: string) {
      const row = db.roles.get(id)
      return row ? new FakeRole({ ...row }) : null
    }
  }
  return { Role: FakeRole }
})

vi.mock('@/lib/db/models/RoleHierarchy', () => ({
  carregarOrdem: async () => [...db.ordem],
  comPosicao: async (rows: Array<Record<string, unknown>>) => aplicarPosicoes(rows, [...db.ordem]),
  RoleHierarchy: {
    updateOne: async (_filter: unknown, update: { $push?: { ordem: unknown }; $pull?: { ordem: unknown }; $set?: { ordem: string[] } }) => {
      if (update.$push) db.ordem.push(String(update.$push.ordem))
      if (update.$pull) db.ordem = db.ordem.filter((id) => id !== String(update.$pull!.ordem))
      if (update.$set) db.ordem = [...update.$set.ordem]
    },
  },
}))

vi.mock('@/lib/auth/access', () => ({
  getRolesByIds: async (ids: string[]) =>
    aplicarPosicoes(ids.map((id) => db.roles.get(id)).filter((row): row is Record<string, unknown> => Boolean(row)), [...db.ordem]).map(toRoleLike),
}))

import { GET as listGET, POST } from '@/app/api/roles/route'
import { DELETE, GET as oneGET, PUT } from '@/app/api/roles/[id]/route'
import { PUT as membersPUT } from '@/app/api/roles/[id]/members/route'
import { PUT as reorderPUT } from '@/app/api/roles/reorder/route'
import { buildAuthContext } from '@/lib/auth/context'
import { AuthorizationError } from '@/lib/auth/errors'
import { makeRoleRow, makeUser } from '../../helpers/auth'

const ID = {
  admin: 'a00000000000000000000001',
  diretoria: 'a00000000000000000000002',
  gerente: 'a00000000000000000000003',
  vendedor: 'a00000000000000000000004',
}
const OTHER_USER = 'eeeeeeeeeeeeeeeeeeeeeeee'

function seed() {
  db.roles.clear()
  db.seq = 0
  for (const slug of ['admin', 'diretoria', 'gerente', 'vendedor'] as const) {
    // `posicao` não é campo do documento: vem da lista `db.ordem`.
    const row: Record<string, unknown> = makeRoleRow(slug, { _id: ID[slug] })
    delete row.posicao
    db.roles.set(ID[slug], row)
  }
  db.ordem = [ID.admin, ID.diretoria, ID.gerente, ID.vendedor]
}

const adminCaller = () => buildAuthContext(makeUser(['admin']))
/** Chamador não-administrador com `roles.*`: passa na rota, mas não tem autoridade de definir perfis. */
const customCaller = (permissoes: string[], overrides: Record<string, unknown> = {}) =>
  buildAuthContext(makeUser([], [], { cargos: [makeRoleRow('custom', { _id: 'c'.repeat(24), posicao: 1, permissoes, ...overrides })] }))

const as = (auth: unknown) => mocks.getAuthContext.mockResolvedValue(auth)

const url = (path: string) => `http://localhost/api/roles${path}`
const req = (method: string, path = '', body?: unknown) =>
  new NextRequest(url(path), { method, ...(body !== undefined ? { body: JSON.stringify(body), headers: { 'content-type': 'application/json' } } : {}) })
const params = (id: string) => ({ params: Promise.resolve({ id }) })
const noParams = { params: Promise.resolve({}) as Promise<Record<string, never>> }

const member = (id: string, cargos: string[], filiais: string[] = ['f1']) => ({
  id,
  nome: `Usuário ${id.slice(0, 4)}`,
  email: `${id}@x.com`,
  ativo: true,
  pendente: false,
  cargos: cargos.map((cargoId) => ({ id: cargoId, nome: 'x', cor: 'cinza' })),
  empresas: [{ companyId: 'aaaaaaaaaaaaaaaaaaaaaaaa', filiais }],
  ultimoAcesso: null,
  gerenciavel: true,
})

const validRole = { nome: 'Analista', descricao: '', cor: 'azul', permissoes: ['clients.view'], escopos: ['carteira'], ativo: true }

beforeEach(() => {
  vi.clearAllMocks()
  seed()
  mocks.listUsers.mockResolvedValue([])
  mocks.updateUser.mockResolvedValue(undefined)
})

describe('GET /api/roles', () => {
  it('roles.view recebe o documento completo na ordem da hierarquia, com usuariosCount das atribuições', async () => {
    as(customCaller(['roles.view']))
    mocks.listUsers.mockResolvedValue([member(OTHER_USER, [ID.gerente])])
    const res = await listGET(req('GET'), noParams)
    expect(res.status).toBe(200)
    const { data } = await res.json()
    expect(data.roles.map((r: Row) => r.slug)).toEqual(['admin', 'diretoria', 'gerente', 'vendedor'])
    expect(data.roles.find((r: Row) => r.slug === 'gerente')).toMatchObject({ escopos: ['empresa', 'filial'], usuariosCount: 1 })
  })

  it('users.view recebe só {_id, nome, cor, ativo}', async () => {
    as(customCaller(['users.view']))
    const { data } = await (await listGET(req('GET'), noParams)).json()
    expect(Object.keys(data.roles[0]).sort()).toEqual(['_id', 'ativo', 'cor', 'nome'])
  })

  it('403 sem roles.view/users.*; 401 sem sessão', async () => {
    as(customCaller(['clients.view']))
    expect((await listGET(req('GET'), noParams)).status).toBe(403)
    mocks.getAuthContext.mockRejectedValue(new AuthorizationError(401))
    expect((await listGET(req('GET'), noParams)).status).toBe(401)
  })

  it('perfil INATIVO não concede nada: roles.view vindo só dele dá 403', async () => {
    as(customCaller(['roles.view', 'roles.edit'], { ativo: false }))
    expect((await listGET(req('GET'), noParams)).status).toBe(403)
    expect((await POST(req('POST', '', validRole), noParams)).status).toBe(403)
  })
})

describe('GET /api/roles/[id]', () => {
  it('exige roles.view (users.view não basta) e 404 para id inexistente', async () => {
    as(customCaller(['users.view', 'users.edit']))
    expect((await oneGET(req('GET', `/${ID.gerente}`), params(ID.gerente))).status).toBe(403)

    as(customCaller(['roles.view']))
    const res = await oneGET(req('GET', `/${ID.gerente}`), params(ID.gerente))
    expect(res.status).toBe(200)
    expect((await res.json()).data).toMatchObject({ slug: 'gerente', posicao: 2, usuariosCount: 0 })
    expect((await oneGET(req('GET', '/ffffffffffffffffffffffff'), params('ffffffffffffffffffffffff'))).status).toBe(404)
  })
})

describe('POST /api/roles', () => {
  it('administrador cria com escopos; perfil entra no pé da hierarquia e é auditado', async () => {
    as(adminCaller())
    const res = await POST(req('POST', '', validRole), noParams)
    expect(res.status).toBe(201)
    const { data } = await res.json()
    expect(data).toMatchObject({ slug: 'analista', escopos: ['carteira'], permissoes: ['clients.view'] })
    expect(db.ordem.at(-1)).toBe(data._id)
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ acao: 'CRIAR', entidade: 'Perfil' }))
  })

  it('escopos aceita só filial/carteira', async () => {
    as(adminCaller())
    const res = await POST(req('POST', '', { ...validRole, escopos: ['regiao'] }), noParams)
    expect(res.status).toBe(400)
    expect(db.roles.size).toBe(4)
  })

  it('403 sem roles.edit', async () => {
    as(customCaller(['roles.view']))
    expect((await POST(req('POST', '', validRole), noParams)).status).toBe(403)
  })

  it('chave que o chamador não possui é recusada (monotonicidade)', async () => {
    as(customCaller(['roles.view', 'roles.edit', 'clients.view']))
    const res = await POST(req('POST', '', { ...validRole, permissoes: ['clients.view', 'campaigns.approve'] }), noParams)
    expect(res.status).toBe(403)
    const body = await res.json()
    expect(body.code).toBe('UNGRANTABLE')
    expect(body.details).toEqual(['campaigns.approve'])
  })

  it('hierarquia fail-closed: sem coringa não define perfis, mesmo com as chaves', async () => {
    as(customCaller(['roles.view', 'roles.edit', 'clients.view']))
    const res = await POST(req('POST', '', validRole), noParams)
    expect(res.status).toBe(403)
    expect((await res.json()).code).toBe('HIERARCHY')
  })

  it('coringa e slug admin são reservados', async () => {
    as(adminCaller())
    expect((await POST(req('POST', '', { ...validRole, permissoes: ['*'] }), noParams)).status).toBe(400)
    expect((await POST(req('POST', '', { ...validRole, nome: 'Admin' }), noParams)).status).toBe(409)
  })
})

describe('PUT/DELETE /api/roles/[id]', () => {
  it('edita escopos e permissões com auditoria antes/depois', async () => {
    as(adminCaller())
    const res = await PUT(req('PUT', `/${ID.vendedor}`, { escopos: ['carteira'] }), params(ID.vendedor))
    expect(res.status).toBe(200)
    expect(db.roles.get(ID.vendedor)?.escopos).toEqual(['carteira'])
    expect(mocks.recordAudit).toHaveBeenCalledWith(
      expect.objectContaining({ acao: 'ATUALIZAR', antes: expect.objectContaining({ escopos: ['empresa', 'filial', 'carteira'] }) }),
    )
  })

  it('restrição por filial sem restrição por empresa é recusada (400)', async () => {
    as(adminCaller())
    const res = await PUT(req('PUT', `/${ID.gerente}`, { escopos: ['filial'] }), params(ID.gerente))
    expect(res.status).toBe(400)
    expect(db.roles.get(ID.gerente)?.escopos).toEqual(['empresa', 'filial'])
  })

  it('Administrador: só nome/descrição/cor', async () => {
    as(adminCaller())
    expect((await PUT(req('PUT', `/${ID.admin}`, { cor: 'roxo' }), params(ID.admin))).status).toBe(200)
    expect((await PUT(req('PUT', `/${ID.admin}`, { permissoes: [] }), params(ID.admin))).status).toBe(400)
    expect((await PUT(req('PUT', `/${ID.admin}`, { escopos: ['filial'] }), params(ID.admin))).status).toBe(400)
    expect(db.roles.get(ID.admin)?.permissoes).toEqual(['*'])
  })

  it('Administrador não é excluível; perfil com membros → 409; sem membros exclui e sai da hierarquia', async () => {
    as(adminCaller())
    expect((await DELETE(req('DELETE', `/${ID.admin}`), params(ID.admin))).status).toBe(403)

    mocks.listUsers.mockResolvedValue([member(OTHER_USER, [ID.gerente])])
    const withMembers = await DELETE(req('DELETE', `/${ID.gerente}`), params(ID.gerente))
    expect(withMembers.status).toBe(409)
    expect((await withMembers.json()).code).toBe('ROLE_HAS_MEMBERS')

    expect(mocks.removeRoleFromCourses).not.toHaveBeenCalled()
    expect((await DELETE(req('DELETE', `/${ID.vendedor}`), params(ID.vendedor))).status).toBe(200)
    expect(db.roles.has(ID.vendedor)).toBe(false)
    // O perfil excluído sai da lista de perfis de todos os cursos do Aprender.
    expect(mocks.removeRoleFromCourses).toHaveBeenCalledWith(ID.vendedor, expect.anything())
    expect(db.ordem).not.toContain(ID.vendedor)
  })

  it('ZC-17: perfil usado só como perfil de uma empresa também conta como membro (409)', async () => {
    as(adminCaller())
    const porEmpresa = { ...member(OTHER_USER, []), empresas: [{ companyId: 'c1', filiais: [], regionais: [], cargos: [ID.vendedor] }] }
    mocks.listUsers.mockResolvedValue([porEmpresa])
    const res = await DELETE(req('DELETE', `/${ID.vendedor}`), params(ID.vendedor))
    expect(res.status).toBe(409)
    expect((await res.json()).code).toBe('ROLE_HAS_MEMBERS')
    expect(db.roles.has(ID.vendedor)).toBe(true)
  })

  it('403 sem roles.edit e fora da hierarquia', async () => {
    as(customCaller(['roles.view']))
    expect((await PUT(req('PUT', `/${ID.vendedor}`, { nome: 'X' }), params(ID.vendedor))).status).toBe(403)
    expect((await DELETE(req('DELETE', `/${ID.vendedor}`), params(ID.vendedor))).status).toBe(403)

    as(customCaller(['roles.view', 'roles.edit']))
    expect((await PUT(req('PUT', `/${ID.vendedor}`, { nome: 'X' }), params(ID.vendedor))).status).toBe(403)
    expect(db.roles.get(ID.vendedor)?.nome).toBe('Vendedor')
  })
})

describe('PUT /api/roles/reorder', () => {
  it('reordena por splice e audita', async () => {
    as(adminCaller())
    const res = await reorderPUT(req('PUT', '/reorder', { ordem: [ID.vendedor, ID.gerente] }), noParams)
    expect(res.status).toBe(200)
    expect(db.ordem).toEqual([ID.admin, ID.diretoria, ID.vendedor, ID.gerente])
    expect(mocks.recordAudit).toHaveBeenCalled()
  })

  it('Administrador não sai do topo; sem roles.edit 403; sem coringa 403 (fail-closed)', async () => {
    as(adminCaller())
    expect((await reorderPUT(req('PUT', '/reorder', { ordem: [ID.diretoria, ID.admin] }), noParams)).status).toBe(409)

    as(customCaller(['roles.view']))
    expect((await reorderPUT(req('PUT', '/reorder', { ordem: [ID.vendedor, ID.gerente] }), noParams)).status).toBe(403)

    as(customCaller(['roles.view', 'roles.edit']))
    expect((await reorderPUT(req('PUT', '/reorder', { ordem: [ID.vendedor, ID.gerente] }), noParams)).status).toBe(403)
    expect(db.ordem).toEqual([ID.admin, ID.diretoria, ID.gerente, ID.vendedor])
  })
})

describe('PUT /api/roles/[id]/members', () => {
  const caller = () => adminCaller()

  it('aplica entradas e saídas via updateUser (atribuição do usuário)', async () => {
    const saiu = 'dddddddddddddddddddddddd'
    mocks.listUsers.mockResolvedValue([member(OTHER_USER, [ID.vendedor]), member(saiu, [ID.diretoria, ID.gerente])])
    as(caller())
    const res = await membersPUT(req('PUT', `/${ID.gerente}/members`, { membros: [OTHER_USER] }), params(ID.gerente))
    expect(res.status).toBe(200)
    expect(mocks.updateUser).toHaveBeenCalledWith(OTHER_USER, { cargos: [ID.vendedor, ID.gerente] }, expect.anything())
    expect(mocks.updateUser).toHaveBeenCalledWith(saiu, { cargos: [ID.diretoria] }, expect.anything())
  })

  it('exige users.edit além de roles.edit', async () => {
    as(customCaller(['roles.view', 'roles.edit']))
    const res = await membersPUT(req('PUT', `/${ID.gerente}/members`, { membros: [] }), params(ID.gerente))
    expect(res.status).toBe(403)
    expect(mocks.updateUser).not.toHaveBeenCalled()
  })

  it('perfil inativo não ganha membros (409) e ninguém altera a si próprio (403)', async () => {
    db.roles.set(ID.vendedor, { ...db.roles.get(ID.vendedor)!, ativo: false })
    mocks.listUsers.mockResolvedValue([member(OTHER_USER, [ID.diretoria])])
    as(caller())
    expect((await membersPUT(req('PUT', `/${ID.vendedor}/members`, { membros: [OTHER_USER] }), params(ID.vendedor))).status).toBe(409)

    const self = caller()
    mocks.listUsers.mockResolvedValue([member(self.userId, [ID.admin])])
    as(self)
    expect((await membersPUT(req('PUT', `/${ID.diretoria}/members`, { membros: [self.userId] }), params(ID.diretoria))).status).toBe(403)
    expect(mocks.updateUser).not.toHaveBeenCalled()
  })

  it('escopo filial: usuário sem filial vinculada não entra (409)', async () => {
    mocks.listUsers.mockResolvedValue([member(OTHER_USER, [ID.diretoria], [])])
    as(caller())
    const res = await membersPUT(req('PUT', `/${ID.gerente}/members`, { membros: [OTHER_USER] }), params(ID.gerente))
    expect(res.status).toBe(409)
    expect((await res.json()).code).toBe('MISSING_BRANCH')
  })

  it('perfil do usuário não resolvido bloqueia (fail-closed)', async () => {
    mocks.listUsers.mockResolvedValue([member(OTHER_USER, ['ffffffffffffffffffffffff'])])
    as(caller())
    const res = await membersPUT(req('PUT', `/${ID.diretoria}/members`, { membros: [OTHER_USER] }), params(ID.diretoria))
    expect(res.status).toBe(403)
    expect(mocks.updateUser).not.toHaveBeenCalled()
  })
})

describe('perfis da empresa x tela global (ZC-26)', () => {
  const COMPANY_ROLE = 'b00000000000000000000009'
  const seedCompanyRole = () =>
    db.roles.set(COMPANY_ROLE, { ...makeRoleRow('vendedor', { _id: COMPANY_ROLE }), companyId: 'aaaaaaaaaaaaaaaaaaaaaaaa', posicaoHierarquia: 4, origemRoleId: ID.vendedor, sincronizado: true })

  it('a lista global nunca traz perfil de empresa; pelo id, a rota global responde 404', async () => {
    seedCompanyRole()
    as(adminCaller())
    const { data } = await (await listGET(req('GET'), noParams)).json()
    expect(data.roles.map((r: Row) => r._id)).not.toContain(COMPANY_ROLE)
    expect((await oneGET(req('GET', `/${COMPANY_ROLE}`), params(COMPANY_ROLE))).status).toBe(404)
    expect((await PUT(req('PUT', `/${COMPANY_ROLE}`, { nome: 'X' }), params(COMPANY_ROLE))).status).toBe(404)
    expect((await DELETE(req('DELETE', `/${COMPANY_ROLE}`), params(COMPANY_ROLE))).status).toBe(404)
    expect(db.roles.get(COMPANY_ROLE)).toMatchObject({ nome: 'Vendedor', companyId: 'aaaaaaaaaaaaaaaaaaaaaaaa' })
  })

  it('criar, editar e excluir global sincronizam os perfis das empresas; sem falha, nada de `sincronizacao`', async () => {
    as(adminCaller())
    const created = await (await POST(req('POST', '', validRole), noParams)).json()
    expect(mocks.sync.syncGlobalRoleCreated).toHaveBeenCalledWith(created.data._id, expect.anything())
    expect(created.data).not.toHaveProperty('sincronizacao')

    expect((await PUT(req('PUT', `/${ID.vendedor}`, { nome: 'Vendedor Externo' }), params(ID.vendedor))).status).toBe(200)
    expect(mocks.sync.syncGlobalRoleUpdated).toHaveBeenCalledWith(ID.vendedor, expect.anything())

    expect((await DELETE(req('DELETE', `/${ID.vendedor}`), params(ID.vendedor))).status).toBe(200)
    expect(mocks.sync.syncGlobalRoleDeleted).toHaveBeenCalledWith(ID.vendedor, expect.anything())
  })

  it('falha na sincroniza\u00e7\u00e3o n\u00e3o desfaz a grava\u00e7\u00e3o global e volta em `sincronizacao.falhas`', async () => {
    as(adminCaller())
    mocks.sync.syncGlobalRoleUpdated.mockResolvedValueOnce({ empresas: 1, falhas: 2 })
    const res = await PUT(req('PUT', `/${ID.vendedor}`, { nome: 'Vendedor Externo' }), params(ID.vendedor))
    expect(res.status).toBe(200)
    expect((await res.json()).data).toMatchObject({ nome: 'Vendedor Externo', sincronizacao: { falhas: 2 } })
    expect(db.roles.get(ID.vendedor)).toMatchObject({ nome: 'Vendedor Externo' })

    mocks.sync.syncGlobalRoleDeleted.mockRejectedValueOnce(new Error('caiu'))
    const del = await DELETE(req('DELETE', `/${ID.vendedor}`), params(ID.vendedor))
    expect(del.status).toBe(200)
    expect((await del.json()).data).toMatchObject({ id: ID.vendedor, sincronizacao: { falhas: 1 } })
  })
})
