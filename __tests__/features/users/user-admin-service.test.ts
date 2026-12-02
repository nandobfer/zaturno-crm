import { beforeEach, describe, expect, it, vi } from 'vitest'
import { planLimitsMock } from '../../helpers/plan-limits'

const { mocks, lean, db, finds } = vi.hoisted(() => {
  // Banco simulado para as leituras em lote de vínculos (`find().select().lean()`).
  const db = {
    companies: new Set<string>(),
    branches: new Map<string, string>(),
    regions: new Map<string, string>(),
  }
  type Query = { _id: { $in: string[] }; companyId: { $in: string[] } }
  const rows = (key: 'branches' | 'regions') => (q: Query, owners = db[key]) =>
    q._id.$in.filter((id) => owners.has(id) && q.companyId.$in.includes(owners.get(id)!)).map((id) => ({ _id: id, companyId: owners.get(id) }))
  const chain = (fn: (q: Query) => unknown) => (q: Query) => ({ select: () => ({ lean: async () => fn(q) }) })
  return {
  db,
  lean: (fn: (...a: unknown[]) => unknown) => (...args: unknown[]) => ({ lean: () => fn(...args) }),
  finds: {
    company: vi.fn(chain((q) => q._id.$in.filter((id) => db.companies.has(id)).map((id) => ({ _id: id })))),
    branch: chain(rows('branches')),
    region: chain(rows('regions')),
  },
  mocks: {
  exists: vi.fn(),
  findById: vi.fn(),
  findOneAndUpdate: vi.fn(),
  deleteOne: vi.fn(),
  save: vi.fn(),
  companyCount: vi.fn(),
  branchCount: vi.fn(),
  regionCount: vi.fn(),
  getRoles: vi.fn(),
  recordAudit: vi.fn(),
  updateOne: vi.fn(),
  account: {
    createProfileWithAccount: vi.fn(),
    getAssignment: vi.fn(),
    listAssignments: vi.fn(),
    setAssignment: vi.fn(),
  },
  userFind: vi.fn(),
  // ZC-82: contas sem senha e sem Google (aguardando o convite) e o envio do convite.
  pendingRows: vi.fn(async (_query: unknown) => [] as Array<{ _id: string }>),
  inviteAvailability: vi.fn(async () => ({ disponivel: true, motivo: null as string | null })),
  inviteAccount: vi.fn(async () => ({ enviado: true, motivo: null as string | null })),
  notifyAccountCreated: vi.fn(async (_account: unknown) => undefined),
  },
  }
})

vi.mock('@/features/company-plan/services/plan-limits', () => planLimitsMock())
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/User', () => {
  function User(this: Record<string, unknown>, data: Record<string, unknown>) {
    Object.assign(this, data, { _id: 'eeeeeeeeeeeeeeeeeeeeeeee' })
  }
  User.prototype.set = vi.fn()
  User.prototype.save = function () {
    return mocks.save(this)
  }
  User.prototype.toObject = function () {
    return { ...this }
  }
  Object.assign(User, { exists: mocks.exists, findById: lean(mocks.findById), findOneAndUpdate: lean(mocks.findOneAndUpdate), deleteOne: mocks.deleteOne, updateOne: mocks.updateOne, find: (query?: Record<string, unknown>) => (query && 'senhaHash' in query ? { select: () => ({ lean: () => mocks.pendingRows(query) }) } : { sort: () => ({ lean: mocks.userFind }) }) })
  return { User }
})
vi.mock('@/lib/db/models/Role', () => ({ Role: {} }))
vi.mock('@/lib/db/models/Company', () => ({ Company: { countDocuments: mocks.companyCount, find: finds.company } }))
vi.mock('@/lib/db/models/Branch', () => ({ Branch: { countDocuments: mocks.branchCount, find: finds.branch } }))
vi.mock('@/lib/db/models/Region', () => ({ Region: { countDocuments: mocks.regionCount, find: finds.region } }))
vi.mock('@/lib/db/models/RoleHierarchy', () => ({ comPosicao: vi.fn() }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/auth/access', () => ({ getRolesByIds: mocks.getRoles }))
vi.mock('@/features/users/services/account-admin', () => mocks.account)
vi.mock('@/features/auth/services/account-invites', () => ({ inviteAvailability: mocks.inviteAvailability, inviteAccount: mocks.inviteAccount, notifyAccountCreated: mocks.notifyAccountCreated }))
vi.mock('@/lib/companies/logo', () => ({ getCompanyLogoUrl: async (key?: string) => (key ? `https://s3.test/${key}` : null) }))

import { createUser, deleteUser, listUsers, resendUserInvite, updateUser } from '@/features/users/services/user-admin-service'
import { assertUsersFit, PlanLimitError } from '@/features/company-plan/services/plan-limits'
import { buildAuthContext } from '@/lib/auth/context'
import { makeRoleRow, makeUser, IDS } from '../../helpers/auth'

const roleRow = (slug: string) => ({ ...makeRoleRow(slug), id: `role-${slug}` })
const admin = buildAuthContext(makeUser(['admin']))
const gerente = buildAuthContext(makeUser(['gerente']))
const TARGET = 'eeeeeeeeeeeeeeeeeeeeeeee'
const empresas = [{ companyId: IDS.companyA, filiais: [IDS.branch1], regionais: [] }]

beforeEach(() => {
  vi.clearAllMocks()
  db.companies = new Set([IDS.companyA])
  db.branches = new Map([[IDS.branch1, IDS.companyA]])
  db.regions = new Map()
  mocks.exists.mockResolvedValue(null)
  mocks.companyCount.mockResolvedValue(1)
  mocks.branchCount.mockResolvedValue(1)
  mocks.getRoles.mockImplementation(async (ids: string[]) => ids.map((id) => roleRow(id.replace('role-', ''))))
  mocks.account.getAssignment.mockResolvedValue({ roles: [], extra: { empresas: [] } })
  mocks.pendingRows.mockResolvedValue([])
  mocks.inviteAvailability.mockResolvedValue({ disponivel: true, motivo: null })
  mocks.inviteAccount.mockResolvedValue({ enviado: true, motivo: null })
  // A porta única de criação (conta + perfil + atribuição) tem teste próprio (account-admin.test.ts).
  mocks.account.createProfileWithAccount.mockImplementation(async (input: Record<string, unknown>, assignment: unknown) => {
    const row = { _id: TARGET, authId: 'auth_novo', telefone: '', ...input }
    delete (row as Record<string, unknown>).senha
    await mocks.save(row)
    await mocks.account.setAssignment('auth_novo', assignment)
    return row
  })
})

const TEL = '5544999998888'
const SENHA = 'S3nhaForte!'
const novo = (extra: Record<string, unknown> = {}) => ({ nome: 'Ana', email: 'ana@x.com', telefone: TEL, ativo: true, cargos: [] as string[], empresas, senha: SENHA, confirmarSenha: SENHA, ...extra })

describe('cadastrar usuário', () => {
  it('cria a conta com a senha inicial, o perfil (com celular) e a atribuição; audita sem senha', async () => {
    const dto = await createUser(novo({ cargos: ['role-vendedor'] }), admin)
    expect(mocks.account.createProfileWithAccount).toHaveBeenCalledWith(
      { nome: 'Ana', email: 'ana@x.com', telefone: TEL, ativo: true, senha: SENHA },
      { roles: ['role-vendedor'], extra: { empresas } },
      admin.authId,
    )
    expect(mocks.save).toHaveBeenCalledWith(expect.objectContaining({ authId: 'auth_novo', email: 'ana@x.com', telefone: TEL }))
    expect(mocks.account.setAssignment).toHaveBeenCalledWith('auth_novo', { roles: ['role-vendedor'], extra: { empresas } })
    expect(dto).toMatchObject({ telefone: TEL, cargos: [expect.objectContaining({ id: 'role-vendedor' })], empresas })
    expect(dto).not.toHaveProperty('emailBoasVindas')
    const audit = mocks.recordAudit.mock.calls[0]![0] as { depois: Record<string, unknown> }
    expect(audit.depois).toMatchObject({ telefone: TEL, cargos: ['role-vendedor'], senhaInicial: true })
    expect(JSON.stringify(audit)).not.toContain(SENHA)
    expect(dto).not.toHaveProperty('senhaHash')
  })

  it('Mongo falhou: nada de atribuição nem auditoria', async () => {
    mocks.save.mockRejectedValueOnce(new Error('mongo fora'))
    await expect(createUser(novo(), admin)).rejects.toThrow('mongo fora')
    expect(mocks.account.setAssignment).not.toHaveBeenCalled()
    expect(mocks.recordAudit).not.toHaveBeenCalled()
  })

  it('inativo: grava o perfil com ativo=false (sem acesso)', async () => {
    await createUser(novo({ ativo: false }), admin)
    expect(mocks.save).toHaveBeenCalledWith(expect.objectContaining({ ativo: false }))
  })

  it('e-mail já cadastrado → 409; filial de outra empresa → 400', async () => {
    mocks.exists.mockResolvedValue({ _id: 'x' })
    await expect(createUser(novo(), admin)).rejects.toMatchObject({ status: 409 })
    mocks.exists.mockResolvedValue(null)
    mocks.branchCount.mockResolvedValue(0)
    await expect(createUser(novo(), admin)).rejects.toMatchObject({ status: 400 })
  })

  it('vínculo por regional: grava a regional; regional de outra empresa ou inativa → 400', async () => {
    const porRegional = [{ companyId: IDS.companyA, filiais: [], regionais: ['cccccccccccccccccccccccc'] }]
    mocks.regionCount.mockResolvedValue(1)
    await createUser(novo({ empresas: porRegional }), admin)
    expect(mocks.regionCount).toHaveBeenCalledWith({ _id: { $in: porRegional[0]!.regionais }, companyId: IDS.companyA, ativa: true })
    expect(mocks.account.setAssignment).toHaveBeenCalledWith('auth_novo', { roles: [], extra: { empresas: porRegional } })

    mocks.regionCount.mockResolvedValue(0)
    await expect(createUser(novo({ empresas: porRegional }), admin)).rejects.toMatchObject({ status: 400, code: 'INVALID_REGION' })
  })

  it('não concede cargo acima do próprio (Gerente não dá Administrador)', async () => {
    await expect(createUser(novo({ cargos: ['role-admin'], empresas: [] }), gerente)).rejects.toMatchObject({ status: 403 })
  })
  it('limite de usuários do plano (ZC-12): empresa no limite bloqueia o cadastro sem criar a conta', async () => {
    vi.mocked(assertUsersFit).mockRejectedValueOnce(new PlanLimitError({ feature: 'usuarios', plano: 'Lua', limite: 2, necessario: 1, saldo: 0 }, false))
    await expect(createUser(novo(), admin)).rejects.toMatchObject({ status: 409, code: 'PLAN_LIMIT_REACHED' })
    expect(assertUsersFit).toHaveBeenCalledWith([IDS.companyA])
    expect(mocks.account.createProfileWithAccount).not.toHaveBeenCalled()
  })

  it('ZC-82, convite por e-mail: conta SEM senha, auditoria com `convite`, convite enviado em nome de quem cadastra', async () => {
    const dto = await createUser(novo({ acesso: 'convite', senha: '', confirmarSenha: '' }), admin)
    expect(mocks.account.createProfileWithAccount).toHaveBeenCalledWith(expect.objectContaining({ email: 'ana@x.com', senha: null }), expect.anything(), admin.authId)
    const audit = mocks.recordAudit.mock.calls[0]![0] as { depois: Record<string, unknown> }
    expect(audit.depois).toMatchObject({ convite: true })
    expect(audit.depois).not.toHaveProperty('senhaInicial')
    expect(mocks.inviteAccount).toHaveBeenCalledWith('auth_novo', expect.objectContaining({ userId: admin.userId }))
    expect(dto).toMatchObject({ aguardandoSenha: true, convite: { enviado: true, motivo: null } })
  })

  it('ZC-82: senha inicial (padrão sem `acesso`) não envia convite e devolve `convite: null`', async () => {
    const dto = await createUser(novo(), admin)
    expect(mocks.inviteAccount).not.toHaveBeenCalled()
    expect(dto).toMatchObject({ aguardandoSenha: false, convite: null })
    // A confirmação de cadastro sai para a conta criada com senha (em segundo plano), com quem cadastrou.
    expect(mocks.notifyAccountCreated).toHaveBeenCalledWith({ accountId: 'auth_novo', nome: 'Ana', email: 'ana@x.com', actorId: admin.userId })
  })

  it('ZC-82: confirmação de cadastro não sai no convite (o convite é o e-mail) nem para usuário inativo', async () => {
    await createUser(novo({ acesso: 'convite', senha: '', confirmarSenha: '' }), admin)
    await createUser(novo({ ativo: false }), admin)
    expect(mocks.notifyAccountCreated).not.toHaveBeenCalled()
  })

  it('ZC-82: convite indisponível → 409 INVITE_UNAVAILABLE com o motivo, sem criar a conta; falha no envio não desfaz o cadastro', async () => {
    mocks.inviteAvailability.mockResolvedValueOnce({ disponivel: false, motivo: 'O convite por e-mail está desligado em Integrações › Autenticação.' })
    await expect(createUser(novo({ acesso: 'convite', senha: '', confirmarSenha: '' }), admin)).rejects.toMatchObject({ status: 409, code: 'INVITE_UNAVAILABLE', message: 'O convite por e-mail está desligado em Integrações › Autenticação.' })
    expect(mocks.account.createProfileWithAccount).not.toHaveBeenCalled()
    mocks.inviteAccount.mockResolvedValueOnce({ enviado: false, motivo: 'SMTP recusou' })
    const dto = await createUser(novo({ acesso: 'convite', senha: '', confirmarSenha: '' }), admin)
    expect(mocks.account.createProfileWithAccount).toHaveBeenCalled()
    expect(dto.convite).toEqual({ enviado: false, motivo: 'SMTP recusou' })
  })
})

describe('reenviar convite (ZC-82)', () => {
  const pendente = { _id: TARGET, authId: 'auth_alvo', nome: 'Ana', email: 'ana@x.com', ativo: true }

  it('quem aguarda a senha recebe um convite novo; a lista marca "aguardando"', async () => {
    mocks.findById.mockResolvedValue(pendente)
    mocks.pendingRows.mockResolvedValue([{ _id: TARGET }])
    await expect(resendUserInvite(TARGET, admin)).resolves.toEqual({ enviado: true, motivo: null })
    expect(mocks.inviteAccount).toHaveBeenCalledWith('auth_alvo', expect.objectContaining({ userId: admin.userId }))
    mocks.userFind.mockResolvedValue([pendente])
    mocks.account.listAssignments.mockResolvedValue(new Map())
    expect((await listUsers(admin))[0]).toMatchObject({ id: TARGET, aguardandoSenha: true })
  })

  it('senha definida (ou Google) → 409 PASSWORD_ALREADY_SET; inativo → 409 USER_INACTIVE; inexistente → 404; nada é enviado', async () => {
    mocks.findById.mockResolvedValue(pendente)
    await expect(resendUserInvite(TARGET, admin)).rejects.toMatchObject({ status: 409, code: 'PASSWORD_ALREADY_SET' })
    mocks.findById.mockResolvedValue({ ...pendente, ativo: false })
    await expect(resendUserInvite(TARGET, admin)).rejects.toMatchObject({ status: 409, code: 'USER_INACTIVE' })
    mocks.findById.mockResolvedValue(null)
    await expect(resendUserInvite(TARGET, admin)).rejects.toMatchObject({ status: 404 })
    expect(mocks.inviteAccount).not.toHaveBeenCalled()
  })

  it('usuário acima na hierarquia → 403 HIERARCHY', async () => {
    mocks.findById.mockResolvedValue(pendente)
    mocks.pendingRows.mockResolvedValue([{ _id: TARGET }])
    mocks.account.getAssignment.mockResolvedValue({ roles: ['role-admin'], extra: { empresas: [] } })
    await expect(resendUserInvite(TARGET, gerente)).rejects.toMatchObject({ status: 403, code: 'HIERARCHY' })
    expect(mocks.inviteAccount).not.toHaveBeenCalled()
  })
})

describe('editar usuário', () => {
  const active = { _id: TARGET, authId: 'user_t', nome: 'Téo', email: 't@x.com', ativo: true }

  it('grava cargos/vínculos na atribuição e audita antes/depois', async () => {
    mocks.findById.mockResolvedValue(active)
    mocks.account.getAssignment.mockResolvedValue({ roles: ['role-vendedor'], extra: { empresas: [] } })
    await updateUser(TARGET, { empresas }, admin)
    expect(mocks.account.setAssignment).toHaveBeenCalledWith('user_t', { roles: ['role-vendedor'], extra: { empresas } })
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ acao: 'ATUALIZAR', entidade: 'Usuario' }))
  })

  it('limite de usuários do plano (ZC-12): empresa nova no vínculo passa pelo limite; sem saldo, nada é gravado', async () => {
    mocks.findById.mockResolvedValue(active)
    mocks.account.getAssignment.mockResolvedValue({ roles: ['role-vendedor'], extra: { empresas: [] } })
    vi.mocked(assertUsersFit).mockRejectedValueOnce(new PlanLimitError({ feature: 'usuarios', plano: 'Lua', limite: 2, necessario: 1, saldo: 0 }, false))
    await expect(updateUser(TARGET, { empresas }, admin)).rejects.toMatchObject({ code: 'PLAN_LIMIT_REACHED' })
    expect(assertUsersFit).toHaveBeenCalledWith([IDS.companyA])
    expect(mocks.account.setAssignment).not.toHaveBeenCalled()
  })

  describe('perfis por empresa (ZC-17)', () => {
    // Ids de perfil como no banco: a atribuição descarta ids que não são ObjectId.
    const R = { vendedor: 'a00000000000000000000005', diretoria: 'a00000000000000000000002' }
    const slugOf = (id: string) => Object.entries(R).find(([, value]) => value === id)?.[0] ?? id.replace('role-', '')
    beforeEach(() => {
      mocks.getRoles.mockImplementation(async (ids: string[]) => ids.map((id) => ({ ...roleRow(slugOf(id)), id })))
    })

    it('grava os perfis no vínculo; vínculo sem `cargos` no payload mantém os atuais', async () => {
      mocks.findById.mockResolvedValue(active)
      mocks.account.getAssignment.mockResolvedValue({ roles: [], extra: { empresas: [{ companyId: IDS.companyA, filiais: [], regionais: [], cargos: [R.vendedor] }] } })
      await updateUser(TARGET, { empresas: [{ companyId: IDS.companyA, filiais: [IDS.branch1], regionais: [] }] }, gerente)
      expect(mocks.account.setAssignment).toHaveBeenCalledWith('user_t', {
        roles: [],
        extra: { empresas: [{ companyId: IDS.companyA, filiais: [IDS.branch1], regionais: [], cargos: [R.vendedor] }] },
      })
    })

    it('perfil por empresa acima do próprio → 403 ROLE_ESCALATION; alvo com perfil acima em alguma empresa → 403 HIERARCHY', async () => {
      mocks.findById.mockResolvedValue(active)
      mocks.account.getAssignment.mockResolvedValue({ roles: [], extra: { empresas: [] } })
      await expect(updateUser(TARGET, { empresas: [{ companyId: IDS.companyA, filiais: [], regionais: [], cargos: [R.diretoria] }] }, gerente)).rejects.toMatchObject({ status: 403, code: 'ROLE_ESCALATION' })
      mocks.account.getAssignment.mockResolvedValue({ roles: [], extra: { empresas: [{ companyId: IDS.companyA, filiais: [], regionais: [], cargos: [R.diretoria] }] } })
      await expect(updateUser(TARGET, { nome: 'Outro' }, gerente)).rejects.toMatchObject({ status: 403, code: 'HIERARCHY' })
      expect(mocks.account.setAssignment).not.toHaveBeenCalled()
    })
  })

  it('desativar grava ativo=false no perfil (bloqueia o acesso)', async () => {
    mocks.findById.mockResolvedValue(active)
    mocks.findOneAndUpdate.mockResolvedValue({ ...active, ativo: false })
    const dto = await updateUser(TARGET, { ativo: false }, admin)
    expect(mocks.findOneAndUpdate).toHaveBeenCalledWith({ _id: TARGET }, expect.objectContaining({ $set: { ativo: false } }), expect.anything())
    expect(dto.ativo).toBe(false)
  })

  it('trocar o celular grava no CRM e audita', async () => {
    mocks.findById.mockResolvedValue({ ...active, telefone: '5544999990000' })
    mocks.account.getAssignment.mockResolvedValue({ roles: [], extra: { empresas: [] } })
    await updateUser(TARGET, { telefone: TEL }, admin)
    expect(mocks.updateOne).toHaveBeenCalledWith({ _id: TARGET }, { $set: { telefone: TEL } })
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ acao: 'ATUALIZAR', antes: { telefone: '5544999990000' }, depois: { telefone: TEL } }))
  })

  it('mesmo celular não grava o Mongo', async () => {
    mocks.account.getAssignment.mockResolvedValue({ roles: [], extra: { empresas: [] } })
    mocks.findById.mockResolvedValue({ ...active, telefone: TEL })
    await updateUser(TARGET, { telefone: TEL }, admin)
    expect(mocks.updateOne).not.toHaveBeenCalled()
  })

  it('ninguém se desativa; usuário acima na hierarquia → 403', async () => {
    mocks.findById.mockResolvedValue({ ...active, _id: IDS.user })
    mocks.account.getAssignment.mockResolvedValue({ roles: [], extra: { empresas: [] } })
    await expect(updateUser(IDS.user, { ativo: false }, admin)).rejects.toMatchObject({ status: 409 })

    mocks.findById.mockResolvedValue(active)
    mocks.account.getAssignment.mockResolvedValue({ roles: ['role-admin'], extra: { empresas: [] } })
    await expect(updateUser(TARGET, { nome: 'X' }, gerente)).rejects.toMatchObject({ status: 403 })
  })
})

describe('vínculos com empresas que não existem mais (externos)', () => {
  const active = { _id: TARGET, authId: 'user_t', nome: 'Téo', email: 't@x.com', ativo: true }
  const externo = { companyId: IDS.companyB, filiais: [IDS.branch2], regionais: [] }
  const BRANCH_3 = '333333333333333333333333'
  const APAGADA = 'dddddddddddddddddddddddd'

  it('regressão: trocar só o nome não falha e não toca no vínculo externo', async () => {
    mocks.findById.mockResolvedValue(active)
    mocks.account.getAssignment.mockResolvedValue({ roles: ['role-vendedor'], extra: { empresas: [...empresas, externo] } })
    mocks.findOneAndUpdate.mockResolvedValue({ ...active, nome: 'Teodoro' })
    // O formulário reenvia só os vínculos locais que recebeu da listagem.
    const dto = await updateUser(TARGET, { nome: 'Teodoro', empresas }, admin)
    expect(mocks.companyCount).toHaveBeenCalledWith({ _id: { $in: [IDS.companyA] } })
    expect(mocks.account.setAssignment).not.toHaveBeenCalled()
    expect(dto.empresas).toEqual(empresas)
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ antes: { nome: 'Téo' }, depois: { nome: 'Teodoro' } }))
  })

  it('trocar as empresas locais mantém os externos na atribuição e fora da auditoria', async () => {
    db.branches.set(BRANCH_3, IDS.companyA)
    mocks.findById.mockResolvedValue(active)
    mocks.account.getAssignment.mockResolvedValue({ roles: ['role-vendedor'], extra: { empresas: [...empresas, externo] } })
    const novas = [{ companyId: IDS.companyA, filiais: [BRANCH_3], regionais: [] }]
    await updateUser(TARGET, { empresas: novas }, admin)
    expect(mocks.account.setAssignment).toHaveBeenCalledWith('user_t', { roles: ['role-vendedor'], extra: { empresas: [...novas, externo] } })
    const audit = mocks.recordAudit.mock.calls[0]![0] as { antes: unknown; depois: unknown }
    expect(audit.antes).toEqual({ empresas: [`${IDS.companyA}:${IDS.branch1}`] })
    expect(audit.depois).toEqual({ empresas: [`${IDS.companyA}:${BRANCH_3}`] })
  })

  it('empresa inexistente pedida no payload continua 400 INVALID_COMPANY', async () => {
    mocks.findById.mockResolvedValue(active)
    mocks.account.getAssignment.mockResolvedValue({ roles: [], extra: { empresas: [externo] } })
    mocks.companyCount.mockResolvedValue(0)
    await expect(updateUser(TARGET, { empresas: [externo] }, admin)).rejects.toMatchObject({ status: 400, code: 'INVALID_COMPANY' })
    expect(mocks.account.setAssignment).not.toHaveBeenCalled()
  })

  it('filial/regional apagada no vínculo local é descartada sem erro e sem auditoria', async () => {
    mocks.findById.mockResolvedValue(active)
    mocks.account.getAssignment.mockResolvedValue({
      roles: [],
      extra: { empresas: [{ companyId: IDS.companyA, filiais: [IDS.branch1, APAGADA], regionais: [APAGADA] }, externo] },
    })
    await updateUser(TARGET, {}, admin)
    expect(mocks.account.setAssignment).toHaveBeenCalledWith('user_t', { roles: [], extra: { empresas: [...empresas, externo] } })
    expect(mocks.recordAudit).not.toHaveBeenCalled()
  })

  it('listagem devolve só vínculos locais, sem filiais/regionais inexistentes, em lote', async () => {
    mocks.userFind.mockResolvedValue([active, { ...active, _id: 'ffffffffffffffffffffffff', authId: 'user_u', email: 'u@x.com' }])
    mocks.account.listAssignments.mockResolvedValue(
      new Map([
        ['user_t', { roles: [], extra: { empresas: [{ companyId: IDS.companyA, filiais: [IDS.branch1, APAGADA], regionais: [APAGADA] }, externo] } }],
        ['user_u', { roles: [], extra: { empresas: [externo] } }],
      ]),
    )
    const [teo, outro] = await listUsers()
    expect(teo!.empresas).toEqual(empresas)
    expect(outro!.empresas).toEqual([])
    expect(finds.company).toHaveBeenCalledTimes(1)
  })
})

describe('excluir usuário', () => {
  const active = { _id: TARGET, authId: 'user_t', nome: 'Téo', email: 't@x.com', ativo: true }

  it('remove o perfil do Mongo (com a atribuição), auditando os dados anteriores', async () => {
    mocks.findById.mockResolvedValue(active)
    mocks.account.getAssignment.mockResolvedValue({ roles: ['role-vendedor'], extra: { empresas } })
    await deleteUser(TARGET, admin)
    expect(mocks.deleteOne).toHaveBeenCalledWith({ _id: TARGET })
    expect(mocks.recordAudit).toHaveBeenCalledWith(
      expect.objectContaining({ acao: 'EXCLUIR', entidade: 'Usuario', entidadeId: TARGET, antes: expect.objectContaining({ nome: 'Téo', email: 't@x.com' }) }),
    )
  })

  it('ninguém se exclui (409) nem exclui quem está acima na hierarquia (403)', async () => {
    await expect(deleteUser(IDS.user, admin)).rejects.toMatchObject({ status: 409 })

    mocks.findById.mockResolvedValue(active)
    mocks.account.getAssignment.mockResolvedValue({ roles: ['role-admin'], extra: { empresas: [] } })
    await expect(deleteUser(TARGET, gerente)).rejects.toMatchObject({ status: 403 })
    expect(mocks.deleteOne).not.toHaveBeenCalled()
  })

  it('inexistente → 404', async () => {
    mocks.findById.mockResolvedValue(null)
    await expect(deleteUser(TARGET, admin)).rejects.toMatchObject({ status: 404 })
    expect(mocks.deleteOne).not.toHaveBeenCalled()
  })
})

describe('foto do usuário na lista', () => {
  it('devolve a URL da foto do Meu perfil; sem foto, vazio', async () => {
    const base = { _id: TARGET, authId: 'user_t', nome: 'Téo', email: 't@x.com', ativo: true }
    mocks.userFind.mockResolvedValue([{ ...base, fotoKey: 'users/t/foto.webp' }, { ...base, _id: 'ffffffffffffffffffffffff', authId: 'user_u' }])
    mocks.account.listAssignments.mockResolvedValue(new Map())
    const [comFoto, semFoto] = await listUsers()
    expect(comFoto!.fotoUrl).toBe('https://s3.test/users/t/foto.webp')
    expect(semFoto!.fotoUrl).toBe('')
  })
})
