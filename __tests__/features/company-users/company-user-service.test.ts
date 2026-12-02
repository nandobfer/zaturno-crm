import { beforeEach, describe, expect, it, vi } from 'vitest'
import { toRoleLike } from '@nandobfer/perfix'

const { mocks, profiles, ROLE } = vi.hoisted(() => {
  const ROLE = { admin: 'a00000000000000000000001', diretoria: 'a00000000000000000000002', gerente: 'a00000000000000000000003', supervisor: 'a00000000000000000000004', vendedor: 'a00000000000000000000005' } as const
  const profiles = new Map<string, Record<string, unknown>>()
  const byEmail = (q: { email: string }) => [...profiles.values()].find((p) => p.email === q.email) ?? null
  const lean = (fn: () => unknown) => ({ select: () => ({ lean: async () => fn(), sort: () => ({ lean: async () => fn() }) }) })
  return {
    ROLE,
    profiles,
    mocks: {
      findOne: vi.fn((q: { email: string }) => lean(() => byEmail(q))),
      findById: vi.fn((id: string) => lean(() => profiles.get(id) ?? null)),
      // Lista (por `authId`) e contas que aguardam a senha do convite (ZC-82: sem `senhaHash` e sem `googleSub`).
      find: vi.fn((q: { authId?: { $in: string[] }; _id?: { $in: string[] } }) =>
        lean(() =>
          [...profiles.values()].filter((p) =>
            q.authId ? q.authId.$in.includes(p.authId as string) : !p.senhaHash && !p.googleSub && (!q._id || q._id.$in.map(String).includes(String(p._id))),
          ),
        ),
      ),
      assignments: new Map<string, { roles: string[]; extra: { empresas: Record<string, unknown>[] } }>(),
      setAssignment: vi.fn(),
      createProfileWithAccount: vi.fn(),
      recordAudit: vi.fn(),
      publish: vi.fn(),
      forget: vi.fn(),
      validateLinks: vi.fn(),
      assertUsersFit: vi.fn(async () => undefined),
      notifyTotalChanged: vi.fn(),
      // ZC-26: perfis que a empresa pode dar (os dela + o do dono).
      companyRoleOptionIds: vi.fn(async () => new Set<string>([ROLE.diretoria, ROLE.supervisor, ROLE.vendedor])),
      listCompanyRoleOptions: vi.fn(async () => [] as unknown[]),
      inviteAvailability: vi.fn(async () => ({ disponivel: true, motivo: null as string | null })),
      inviteAccount: vi.fn(async () => ({ enviado: true, motivo: null as string | null })),
      notifyAccountCreated: vi.fn(async (_account: unknown) => undefined),
    },
  }
})

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/User', () => ({ User: { findOne: mocks.findOne, findById: mocks.findById, find: mocks.find } }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/pusher/channels', () => ({ publishCompanyEvent: mocks.publish }))
vi.mock('@/lib/companies/logo', () => ({ getCompanyLogoUrl: async () => null }))
// Ids de perfil como no banco (ObjectId): a atribuição descarta ids inválidos.
vi.mock('@/lib/auth/access', async () => {
  const { makeRoleRow } = await import('../../helpers/auth')
  const slugOf = (id: string) => Object.entries(ROLE).find(([, value]) => value === id)?.[0] ?? id.replace('role-', '')
  return { getRolesByIds: async (ids: string[]) => ids.map((id) => toRoleLike(makeRoleRow(slugOf(id), { _id: id }))), getGlobalRolesByIds: async (ids: string[]) => ids.map((id) => toRoleLike(makeRoleRow(slugOf(id), { _id: id }))) }
})
vi.mock('@/features/users/services/company-members', () => ({ forgetCompanyMembersCache: mocks.forget }))
vi.mock('@/features/companies/services/branch-service', () => ({ listBranches: async () => [] }))
vi.mock('@/features/companies/services/region-service', () => ({ listRegions: async () => [] }))
vi.mock('@/features/users/services/account-admin', () => ({
  getAssignment: async (authId: string) => structuredClone(mocks.assignments.get(authId) ?? { roles: [], extra: { empresas: [] } }),
  listAssignments: async () => new Map(mocks.assignments),
  setAssignment: mocks.setAssignment,
  createProfileWithAccount: mocks.createProfileWithAccount,
}))
vi.mock('@/features/company-plan/services/plan-limits', () => ({ assertUsersFit: mocks.assertUsersFit, notifyTotalChanged: mocks.notifyTotalChanged }))
vi.mock('@/features/company-roles/services/company-role-service', () => ({
  companyRoleOptionIds: mocks.companyRoleOptionIds,
  listCompanyRoleOptions: mocks.listCompanyRoleOptions,
}))
// ZC-82: o envio do convite é do módulo Autenticação (testado na lib); aqui só a disponibilidade e o resultado.
vi.mock('@/features/auth/services/account-invites', () => ({ inviteAvailability: mocks.inviteAvailability, inviteAccount: mocks.inviteAccount, notifyAccountCreated: mocks.notifyAccountCreated }))
vi.mock('@/features/users/services/user-admin-service', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/users/services/user-admin-service')>()),
  validateCompanyLinks: mocks.validateLinks,
}))

import {
  companyUserOptions,
  createCompanyUser,
  resendCompanyUserInvite,
  linkExistingUser,
  listCompanyUsers,
  lookupCompanyUser,
  unlinkCompanyUser,
  updateCompanyLink,
} from '@/features/company-users/services/company-user-service'
import { buildAuthContext, buildCompanyContext } from '@/lib/auth/context'
import { IDS, makeCompany, makeUser, vinculo } from '../../helpers/auth'

const ctx = buildCompanyContext(buildAuthContext(makeUser(['gerente'], [vinculo(IDS.companyA, [IDS.branch1])])), makeCompany(IDS.companyA))!
const OTHER = 'cccccccccccccccccccccccc'
const ANA = 'eeeeeeeeeeeeeeeeeeeeeeee'
const link = { cargos: [ROLE.vendedor], filiais: [IDS.branch1], regionais: [] as string[] }
type Seed = { roles: string[]; extra: { empresas: Record<string, unknown>[] } }

function seedAna(assignment: Seed = { roles: [ROLE.vendedor], extra: { empresas: [{ companyId: IDS.companyB, filiais: [], regionais: [] }] } }) {
  profiles.set(ANA, { _id: ANA, authId: 'auth-ana', nome: 'Ana', email: 'ana@x.com', ativo: true })
  mocks.assignments.set('auth-ana', assignment)
}

const lastAssignment = () => mocks.setAssignment.mock.calls.at(-1)![1]

beforeEach(() => {
  vi.clearAllMocks()
  profiles.clear()
  mocks.assignments.clear()
  mocks.createProfileWithAccount.mockImplementation(async (input: Record<string, unknown>) => ({ _id: OTHER, authId: OTHER, ativo: true, ...input }))
  mocks.assertUsersFit.mockResolvedValue(undefined)
  mocks.inviteAvailability.mockResolvedValue({ disponivel: true, motivo: null })
  mocks.inviteAccount.mockResolvedValue({ enviado: true, motivo: null })
})

describe('limite de usuários do plano (ZC-23, R1)', () => {
  const limitError = () => Object.assign(new Error('Seu plano Lua permite 2 usuários.'), { status: 409, code: 'PLAN_LIMIT_REACHED' })

  it('vincular conta existente acima do limite → 409 PLAN_LIMIT_REACHED, sem gravar o vínculo', async () => {
    seedAna()
    mocks.assertUsersFit.mockRejectedValueOnce(limitError())
    await expect(linkExistingUser(ctx, { email: 'ana@x.com', ...link })).rejects.toMatchObject({ code: 'PLAN_LIMIT_REACHED' })
    expect(mocks.assertUsersFit).toHaveBeenCalledWith([IDS.companyA])
    expect(mocks.setAssignment).not.toHaveBeenCalled()
    expect(mocks.notifyTotalChanged).not.toHaveBeenCalled()
  })

  it('cadastrar conta nova acima do limite → 409, sem criar a conta', async () => {
    mocks.assertUsersFit.mockRejectedValueOnce(limitError())
    await expect(createCompanyUser(ctx, { nome: 'Bia', email: 'bia@x.com', telefone: '', senha: 'Senha@123', ...link })).rejects.toMatchObject({ code: 'PLAN_LIMIT_REACHED' })
    expect(mocks.createProfileWithAccount).not.toHaveBeenCalled()
  })

  it('com espaço (plano + vagas): grava e avisa o indicador de usuários', async () => {
    seedAna()
    await linkExistingUser(ctx, { email: 'ana@x.com', ...link })
    expect(mocks.setAssignment).toHaveBeenCalled()
    expect(mocks.notifyTotalChanged).toHaveBeenCalledWith(IDS.companyA, 'usuarios')
    await createCompanyUser(ctx, { nome: 'Bia', email: 'bia@x.com', telefone: '', senha: 'Senha@123', ...link })
    expect(mocks.notifyTotalChanged).toHaveBeenCalledTimes(2)
  })
})

describe('convidar por e-mail', () => {
  it('a busca devolve só o mínimo: existe, nome, se já é da empresa e se dá para administrar', async () => {
    seedAna()
    expect(await lookupCompanyUser(ctx, 'ana@x.com')).toEqual({ existe: true, nome: 'Ana', jaVinculado: false, gerenciavel: true, id: null })
    expect(await lookupCompanyUser(ctx, 'ninguem@x.com')).toEqual({ existe: false, nome: null, jaVinculado: false, gerenciavel: true, id: null })
  })

  it('conta existente: só ganha o vínculo com esta empresa (perfis da empresa), sem mexer nas outras', async () => {
    seedAna()
    const result = await linkExistingUser(ctx, { email: 'ana@x.com', ...link })
    expect(result.status).toBe('linked')
    expect(lastAssignment()).toEqual({
      roles: [ROLE.vendedor],
      extra: {
        empresas: [
          { companyId: IDS.companyB, filiais: [], regionais: [] },
          { companyId: IDS.companyA, filiais: [IDS.branch1], regionais: [], cargos: [ROLE.vendedor] },
        ],
      },
    })
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ companyId: IDS.companyA, entidade: 'Usuario', acao: 'ATUALIZAR', antes: { empresa: null } }))
    expect(mocks.forget).toHaveBeenCalled()
    expect(mocks.publish).toHaveBeenCalledWith(expect.objectContaining({ companyId: IDS.companyA, payload: { userId: ANA } }))
  })

  it('repetir é idempotente: já vinculado não grava, não audita e não dá erro', async () => {
    seedAna({ roles: [], extra: { empresas: [{ companyId: IDS.companyA, filiais: [], regionais: [], cargos: [ROLE.vendedor] }] } })
    const result = await linkExistingUser(ctx, { email: 'ana@x.com', ...link })
    expect(result.status).toBe('already-linked')
    expect(mocks.setAssignment).not.toHaveBeenCalled()
    expect(mocks.recordAudit).not.toHaveBeenCalled()
  })

  it('e-mail sem conta → 404 USER_NOT_FOUND (a tela abre o cadastro)', async () => {
    await expect(linkExistingUser(ctx, { email: 'ninguem@x.com', ...link })).rejects.toMatchObject({ status: 404, code: 'USER_NOT_FOUND' })
  })

  it('perfil global acima do de quem convida → 403 HIERARCHY', async () => {
    seedAna({ roles: [ROLE.diretoria], extra: { empresas: [] } })
    await expect(linkExistingUser(ctx, { email: 'ana@x.com', ...link })).rejects.toMatchObject({ status: 403, code: 'HIERARCHY' })
  })

  it('perfil que não é desta empresa nem do dono → 400 INVALID_ROLE; acima do próprio → 403 ROLE_ESCALATION', async () => {
    seedAna({ roles: [], extra: { empresas: [] } })
    await expect(linkExistingUser(ctx, { email: 'ana@x.com', ...link, cargos: [ROLE.admin] })).rejects.toMatchObject({ status: 400, code: 'INVALID_ROLE' })
    await expect(linkExistingUser(ctx, { email: 'ana@x.com', ...link, cargos: [ROLE.diretoria] })).rejects.toMatchObject({ status: 403, code: 'ROLE_ESCALATION' })
    expect(mocks.setAssignment).not.toHaveBeenCalled()
  })
})

describe('perfis que a empresa dá (ZC-26)', () => {
  it('as opções são as dos perfis da empresa + o do dono (serviço de perfis da empresa)', async () => {
    const roles = [{ id: ROLE.vendedor, nome: 'Vendedor', cor: 'cinza', descricao: null, permissoes: [], escopos: ['empresa'], bloqueado: false, motivo: null }]
    mocks.listCompanyRoleOptions.mockResolvedValueOnce(roles)
    expect((await companyUserOptions(ctx)).roles).toEqual(roles)
    expect(mocks.listCompanyRoleOptions).toHaveBeenCalledWith(ctx)
  })

  it('perfil global fora das opções só é recusado quando ACRESCENTADO: o que o vínculo já tinha continua aceito', async () => {
    seedAna({ roles: [], extra: { empresas: [{ companyId: IDS.companyA, filiais: [], regionais: [], cargos: [ROLE.vendedor] }] } })
    mocks.companyRoleOptionIds.mockResolvedValue(new Set([ROLE.supervisor]))
    await updateCompanyLink(ctx, ANA, { cargos: [ROLE.vendedor, ROLE.supervisor], filiais: [], regionais: [] })
    expect(lastAssignment().extra.empresas[0].cargos).toEqual([ROLE.vendedor, ROLE.supervisor])
    await expect(updateCompanyLink(ctx, ANA, { cargos: [ROLE.admin], filiais: [], regionais: [] })).rejects.toMatchObject({ status: 400, code: 'INVALID_ROLE' })
    mocks.companyRoleOptionIds.mockResolvedValue(new Set([ROLE.diretoria, ROLE.supervisor, ROLE.vendedor]))
  })
})

describe('cadastrar quem não tem conta', () => {
  const nova = { nome: 'Bia', email: 'bia@x.com', telefone: '5544999998888', senha: 'S3nhaForte!', confirmarSenha: 'S3nhaForte!', ...link }

  it('cria a conta já vinculada SÓ a esta empresa, sem perfil global; audita sem senha', async () => {
    const dto = await createCompanyUser(ctx, nova)
    expect(mocks.createProfileWithAccount).toHaveBeenCalledWith(
      { nome: 'Bia', email: 'bia@x.com', telefone: '5544999998888', ativo: true, senha: 'S3nhaForte!' },
      { roles: [], extra: { empresas: [{ companyId: IDS.companyA, filiais: [IDS.branch1], regionais: [], cargos: [ROLE.vendedor] }] } },
      ctx.auth.authId,
    )
    expect(dto.cargos.map((cargo) => cargo.id)).toEqual([ROLE.vendedor])
    const audit = mocks.recordAudit.mock.calls[0]![0]
    expect(audit).toMatchObject({ acao: 'CRIAR', companyId: IDS.companyA, depois: { origem: 'empresa', senhaInicial: true } })
    expect(JSON.stringify(audit)).not.toContain('S3nhaForte!')
    // ZC-82: conta com senha inicial recebe a confirmação de cadastro.
    expect(mocks.notifyAccountCreated).toHaveBeenCalledWith({ accountId: OTHER, nome: 'Bia', email: 'bia@x.com', actorId: ctx.auth.userId })
  })

  it('e-mail já usado → 409 EMAIL_TAKEN', async () => {
    seedAna()
    await expect(createCompanyUser(ctx, { ...nova, email: 'ana@x.com' })).rejects.toMatchObject({ status: 409, code: 'EMAIL_TAKEN' })
  })

  it('ZC-82, convite por e-mail: conta SEM senha, auditoria com `convite` (sem senha nem token) e o convite enviado por quem cadastra', async () => {
    const dto = await createCompanyUser(ctx, { ...nova, acesso: 'convite', senha: '', confirmarSenha: '' })
    expect(mocks.createProfileWithAccount).toHaveBeenCalledWith(expect.objectContaining({ email: 'bia@x.com', senha: null }), expect.anything(), ctx.auth.authId)
    const audit = mocks.recordAudit.mock.calls[0]![0]
    expect(audit.depois).toMatchObject({ origem: 'empresa', convite: true })
    expect(audit.depois).not.toHaveProperty('senhaInicial')
    expect(mocks.inviteAccount).toHaveBeenCalledWith(OTHER, expect.objectContaining({ userId: ctx.auth.userId }))
    expect(dto).toMatchObject({ aguardandoSenha: true, convite: { enviado: true, motivo: null } })
    expect(mocks.notifyAccountCreated).not.toHaveBeenCalled()
  })

  it('ZC-82: convite que não saiu (SMTP) não desfaz o cadastro — volta o motivo para reenviar', async () => {
    mocks.inviteAccount.mockResolvedValueOnce({ enviado: false, motivo: 'O servidor de e-mail (SMTP) recusou.' })
    const dto = await createCompanyUser(ctx, { ...nova, acesso: 'convite', senha: '', confirmarSenha: '' })
    expect(mocks.createProfileWithAccount).toHaveBeenCalled()
    expect(dto.convite).toEqual({ enviado: false, motivo: 'O servidor de e-mail (SMTP) recusou.' })
  })

  it('ZC-82: convite indisponível → 409 INVITE_UNAVAILABLE com o motivo, ANTES de criar a conta', async () => {
    mocks.inviteAvailability.mockResolvedValueOnce({ disponivel: false, motivo: 'A integração SMTP não tem host configurado.' })
    await expect(createCompanyUser(ctx, { ...nova, acesso: 'convite', senha: '', confirmarSenha: '' })).rejects.toMatchObject({ status: 409, code: 'INVITE_UNAVAILABLE', message: 'A integração SMTP não tem host configurado.' })
    expect(mocks.createProfileWithAccount).not.toHaveBeenCalled()
    expect(mocks.inviteAccount).not.toHaveBeenCalled()
  })

  it('ZC-82: as opções do cadastro trazem a disponibilidade do convite', async () => {
    mocks.inviteAvailability.mockResolvedValueOnce({ disponivel: false, motivo: 'desligado' })
    expect((await companyUserOptions(ctx)).convite).toEqual({ disponivel: false, motivo: 'desligado' })
  })
})

describe('reenviar convite (ZC-82)', () => {
  const vinculada = { roles: [], extra: { empresas: [{ companyId: IDS.companyA, filiais: [], regionais: [], cargos: [ROLE.vendedor] }] } }

  it('quem aguarda a senha recebe um convite novo; a lista marca "aguardando"', async () => {
    seedAna(vinculada)
    expect((await listCompanyUsers(ctx))[0]).toMatchObject({ id: ANA, aguardandoSenha: true })
    await expect(resendCompanyUserInvite(ctx, ANA)).resolves.toEqual({ enviado: true, motivo: null })
    expect(mocks.inviteAccount).toHaveBeenCalledWith('auth-ana', expect.objectContaining({ userId: ctx.auth.userId }))
  })

  it('senha já definida (ou Google) → 409 PASSWORD_ALREADY_SET; inativo → 409 USER_INACTIVE; nada é enviado', async () => {
    seedAna(vinculada)
    profiles.set(ANA, { ...profiles.get(ANA)!, senhaHash: 'hash' })
    expect((await listCompanyUsers(ctx))[0]!.aguardandoSenha).toBe(false)
    await expect(resendCompanyUserInvite(ctx, ANA)).rejects.toMatchObject({ status: 409, code: 'PASSWORD_ALREADY_SET' })
    profiles.set(ANA, { ...profiles.get(ANA)!, senhaHash: null, ativo: false })
    await expect(resendCompanyUserInvite(ctx, ANA)).rejects.toMatchObject({ status: 409, code: 'USER_INACTIVE' })
    expect(mocks.inviteAccount).not.toHaveBeenCalled()
  })

  it('usuário de outra empresa → 404; acima na hierarquia → 403; o próprio → 409', async () => {
    seedAna({ roles: [], extra: { empresas: [{ companyId: IDS.companyB, filiais: [], regionais: [] }] } })
    await expect(resendCompanyUserInvite(ctx, ANA)).rejects.toMatchObject({ status: 404 })
    seedAna({ roles: [], extra: { empresas: [{ companyId: IDS.companyA, filiais: [], regionais: [], cargos: [ROLE.diretoria] }] } })
    await expect(resendCompanyUserInvite(ctx, ANA)).rejects.toMatchObject({ status: 403, code: 'HIERARCHY' })
    await expect(resendCompanyUserInvite(ctx, IDS.user)).rejects.toMatchObject({ status: 409, code: 'SELF_INVITE' })
    expect(mocks.inviteAccount).not.toHaveBeenCalled()
  })
})

describe('lista, edição e remoção do vínculo', () => {
  it('lista só quem tem vínculo com esta empresa', async () => {
    seedAna({ roles: [], extra: { empresas: [{ companyId: IDS.companyA, filiais: [], regionais: [IDS.branch2], cargos: [ROLE.vendedor] }] } })
    profiles.set(OTHER, { _id: OTHER, authId: 'auth-outro', nome: 'Outro', email: 'o@x.com', ativo: true })
    mocks.assignments.set('auth-outro', { roles: [ROLE.vendedor], extra: { empresas: [{ companyId: IDS.companyB, filiais: [], regionais: [] }] } })
    const list = await listCompanyUsers(ctx)
    expect(list.map((user) => user.id)).toEqual([ANA])
    expect(list[0]).toMatchObject({ regionais: [IDS.branch2], acessoTodasEmpresas: false, gerenciavel: true })
  })

  it('editar troca só o vínculo desta empresa', async () => {
    seedAna({
      roles: [ROLE.vendedor],
      extra: { empresas: [{ companyId: IDS.companyA, filiais: [], regionais: [], cargos: [ROLE.vendedor] }, { companyId: IDS.companyB, filiais: [], regionais: [] }] },
    })
    await updateCompanyLink(ctx, ANA, { cargos: [ROLE.supervisor], filiais: [IDS.branch1], regionais: [] })
    expect(lastAssignment().extra.empresas).toEqual([
      { companyId: IDS.companyA, filiais: [IDS.branch1], regionais: [], cargos: [ROLE.supervisor] },
      { companyId: IDS.companyB, filiais: [], regionais: [] },
    ])
  })

  it('remover tira SÓ o vínculo desta empresa: a conta, os perfis e as outras empresas continuam', async () => {
    seedAna({ roles: [ROLE.vendedor], extra: { empresas: [{ companyId: IDS.companyA, filiais: [], regionais: [] }, { companyId: IDS.companyB, filiais: [IDS.branch2], regionais: [] }] } })
    const result = await unlinkCompanyUser(ctx, ANA)
    expect(lastAssignment()).toEqual({ roles: [ROLE.vendedor], extra: { empresas: [{ companyId: IDS.companyB, filiais: [IDS.branch2], regionais: [] }] } })
    expect(result).toEqual({ id: ANA, continuaComAcesso: false })
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ acao: 'ATUALIZAR', depois: { empresa: null } }))
  })

  it('perfil global sem restrição de empresa: avisa que continua com acesso', async () => {
    const admin = buildCompanyContext(buildAuthContext(makeUser(['admin'], [])), makeCompany(IDS.companyA))!
    seedAna({ roles: [ROLE.admin], extra: { empresas: [{ companyId: IDS.companyA, filiais: [], regionais: [] }] } })
    expect((await unlinkCompanyUser(admin, ANA)).continuaComAcesso).toBe(true)
  })

  it('ninguém remove nem edita o próprio vínculo (409) nem quem está acima (403); sem vínculo → 404', async () => {
    await expect(unlinkCompanyUser(ctx, IDS.user)).rejects.toMatchObject({ status: 409, code: 'SELF_UNLINK' })
    await expect(updateCompanyLink(ctx, IDS.user, link)).rejects.toMatchObject({ status: 409, code: 'SELF_LINK' })
    seedAna({ roles: [], extra: { empresas: [{ companyId: IDS.companyA, filiais: [], regionais: [], cargos: [ROLE.diretoria] }] } })
    await expect(unlinkCompanyUser(ctx, ANA)).rejects.toMatchObject({ status: 403, code: 'HIERARCHY' })
    seedAna({ roles: [], extra: { empresas: [{ companyId: IDS.companyB, filiais: [], regionais: [] }] } })
    await expect(unlinkCompanyUser(ctx, ANA)).rejects.toMatchObject({ status: 404 })
    expect(mocks.setAssignment).not.toHaveBeenCalled()
  })
})
