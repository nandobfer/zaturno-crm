import { beforeEach, describe, expect, it, vi } from 'vitest'
import { planLimitsMock } from '../../helpers/plan-limits'

const SENHA = vi.hoisted(() => 'Temp0rariaXyz')
const mocks = vi.hoisted(() => ({
  userFind: vi.fn(),
  recordAudit: vi.fn(),
  inviteInBackground: vi.fn(async () => undefined),
  notifyAccountCreated: vi.fn(async (_account: unknown) => undefined),
  admin: {
    resolveRoles: vi.fn(),
    validateCompanyLinks: vi.fn(),
    createAccountWithProfile: vi.fn(),
    // ZC-82: o convite indisponível recusa o lote (o mesmo 409 do cadastro individual).
    assertInviteAvailable: vi.fn(async (_acesso?: string) => undefined),
    inviterOf: (caller: { userId: string }) => ({ userId: caller.userId, nome: null }),
    snapshot: (profile: { nome: string; ativo: boolean; telefone?: string }, cargos: readonly string[]) => ({ nome: profile.nome, ativo: profile.ativo, telefone: profile.telefone, cargos: [...cargos] }),
  },
}))

vi.mock('@/features/company-plan/services/plan-limits', () => planLimitsMock())
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/db/models/User', () => ({ User: { find: (query: unknown) => ({ select: () => ({ lean: () => mocks.userFind(query) }) }) } }))
vi.mock('@/features/users/services/user-admin-service', () => mocks.admin)
vi.mock('@/features/auth/services/account-invites', () => ({ inviteAccountsInBackground: mocks.inviteInBackground, notifyAccountsCreatedInBackground: mocks.notifyAccountCreated }))
vi.mock('@/lib/auth/password', () => ({ generateTemporaryPassword: () => SENHA }))

import { createBatch, retryBatch, reviewBatch } from '@/features/users/services/batch-create-service'
import { assertUsersFit, PlanLimitError } from '@/features/company-plan/services/plan-limits'
import { DomainError } from '@/lib/auth/company-route'
import type { AuthContext } from '@/lib/auth/context'

const caller = { userId: 'u1', authId: 'c1' } as AuthContext
const CARGO = 'cccccccccccccccccccccccc'
const COMPANY = 'aaaaaaaaaaaaaaaaaaaaaaaa'
const empresas = [{ companyId: COMPANY, filiais: [], regionais: [] }]
const texto = [
  'Ana Souza; ana@x.com; (44) 99999-0001',
  'Bruno Lima; bruno@x.com; 44999990002',
  'Carla Dias; carla@x.com; 44999990003',
  'sem email',
  'Ana de Novo; ana@x.com; 44999990004',
].join('\n')
const input = { texto, cargos: [CARGO], empresas }
const assignment = { roles: [CARGO], extra: { empresas } }
const emails = (criados: { email: string }[]) => criados.map((item) => item.email)

beforeEach(() => {
  vi.clearAllMocks()
  mocks.admin.resolveRoles.mockImplementation(async (_caller: unknown, requested: string[]) => requested)
  mocks.admin.validateCompanyLinks.mockResolvedValue(undefined)
  mocks.admin.createAccountWithProfile.mockImplementation(async (person: { email: string }) => ({ _id: `id-${person.email}`, authId: `auth-${person.email}` }))
  mocks.admin.assertInviteAvailable.mockResolvedValue(undefined)
  // bruno já tem perfil no CRM.
  mocks.userFind.mockImplementation(async (query: { email?: unknown }) => (query.email ? [{ email: 'bruno@x.com' }] : []))
})

describe('revisão do cadastro em lote', () => {
  it('classifica cada linha sem gravar nada', async () => {
    const review = await reviewBatch(input, caller)
    expect(review.linhas.map((row) => [row.email || row.original, row.situacao])).toEqual([
      ['ana@x.com', 'cadastrar'],
      ['bruno@x.com', 'cadastrado'],
      ['carla@x.com', 'cadastrar'],
      ['sem email', 'invalido'],
      ['ana@x.com', 'repetido'],
    ])
    expect(review.contagem).toEqual({ cadastrar: 2, cadastrado: 1, invalido: 1, repetido: 1 })
    expect(mocks.admin.createAccountWithProfile).not.toHaveBeenCalled()
  })

  it('perfil acima do de quem cadastra recusa o lote antes de ler qualquer linha', async () => {
    mocks.admin.resolveRoles.mockRejectedValue(new DomainError(403, 'Você não pode conceder estes perfis', 'ROLE_ESCALATION'))
    await expect(reviewBatch(input, caller)).rejects.toMatchObject({ status: 403 })
    await expect(createBatch(input, caller)).rejects.toMatchObject({ status: 403 })
    expect(mocks.userFind).not.toHaveBeenCalled()
    expect(mocks.admin.createAccountWithProfile).not.toHaveBeenCalled()
  })

  it('mais de 200 e-mails únicos → 400 pedindo para dividir a lista', async () => {
    const grande = Array.from({ length: 201 }, (_, index) => `Pessoa ${index}; p${index}@x.com; 44999${String(index).padStart(6, '0')}`).join('\n')
    await expect(reviewBatch({ ...input, texto: grande }, caller)).rejects.toMatchObject({ status: 400, code: 'BATCH_TOO_LARGE' })
  })
})

describe('cadastrar em lote', () => {
  it('limite de usuários do plano (ZC-12): o lote que passa do saldo é bloqueado inteiro, na revisão e no envio', async () => {
    const limit = () => new PlanLimitError({ feature: 'usuarios', plano: 'Lua', limite: 3, necessario: 2, saldo: 1 }, true)
    vi.mocked(assertUsersFit).mockRejectedValueOnce(limit())
    await expect(reviewBatch(input, caller)).rejects.toMatchObject({ code: 'PLAN_LIMIT_REACHED', message: expect.stringContaining('Esta operação precisa de 2, e restam 1.') })
    expect(assertUsersFit).toHaveBeenCalledWith([COMPANY], 2, { batch: true })
    vi.mocked(assertUsersFit).mockRejectedValueOnce(limit())
    await expect(createBatch(input, caller)).rejects.toMatchObject({ code: 'PLAN_LIMIT_REACHED' })
    expect(mocks.admin.createAccountWithProfile).not.toHaveBeenCalled()
  })

  it('cadastra cada pessoa nova com o celular e os mesmos acessos; audita', async () => {
    const result = await createBatch(input, caller)

    expect(mocks.admin.createAccountWithProfile).toHaveBeenCalledWith({ nome: 'Ana Souza', email: 'ana@x.com', telefone: '5544999990001', ativo: true, senha: SENHA }, assignment, caller)
    expect(mocks.admin.createAccountWithProfile).toHaveBeenCalledWith({ nome: 'Carla Dias', email: 'carla@x.com', telefone: '5544999990003', ativo: true, senha: SENHA }, assignment, caller)
    expect(emails(result.criados).sort()).toEqual(['ana@x.com', 'carla@x.com'])
    expect(result.falhos).toEqual([])
    expect(result).not.toHaveProperty('semEmail')
    expect(result.ignorados.map((item) => item.linha)).toEqual([2, 4, 5])
    expect(mocks.recordAudit).toHaveBeenCalledTimes(2)
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ acao: 'CRIAR', depois: expect.objectContaining({ email: 'ana@x.com', lote: result.lote, senhaTemporaria: true }) }))
  })

  it('cada pessoa criada recebe uma senha temporária, devolvida só na resposta (nunca na auditoria)', async () => {
    const result = await createBatch(input, caller)
    expect(result.criados).toEqual(expect.arrayContaining([{ email: 'ana@x.com', senhaTemporaria: SENHA, convite: false }, { email: 'carla@x.com', senhaTemporaria: SENHA, convite: false }]))
    expect(JSON.stringify(mocks.recordAudit.mock.calls)).not.toContain(SENHA)
  })

  it('recusa volta com o motivo e a pessoa inteira (para o "Tentar de novo"); as demais seguem', async () => {
    mocks.admin.createAccountWithProfile.mockImplementation(async (person: { email: string }) => {
      if (person.email === 'carla@x.com') throw new DomainError(409, 'Já existe um usuário com este e-mail', 'EMAIL_TAKEN')
      return { _id: `id-${person.email}` }
    })
    const result = await createBatch(input, caller)
    expect(result.falhos).toEqual([{ nome: 'Carla Dias', email: 'carla@x.com', telefone: '5544999990003', motivo: 'Já existe um usuário com este e-mail' }])
    expect(emails(result.criados)).toEqual(['ana@x.com'])
  })

  it('e-mail cadastrado entre a revisão e o envio (chave duplicada) fica de fora', async () => {
    mocks.admin.createAccountWithProfile.mockRejectedValue(Object.assign(new Error('E11000'), { code: 11000 }))
    const result = await createBatch(input, caller)
    expect(result.ignorados).toContainEqual(expect.objectContaining({ linha: 1, motivo: expect.stringMatching(/Já cadastrado/) }))
    expect(result.criados).toEqual([])
  })
})

describe('acesso por convite (ZC-82)', () => {
  it('contas SEM senha, auditoria com `convite` e os convites em segundo plano depois das contas', async () => {
    const result = await createBatch({ ...input, acesso: 'convite' }, caller)
    expect(mocks.admin.createAccountWithProfile).toHaveBeenCalledWith({ nome: 'Ana Souza', email: 'ana@x.com', telefone: '5544999990001', ativo: true, senha: null }, assignment, caller)
    expect(result.criados).toEqual(expect.arrayContaining([{ email: 'ana@x.com', senhaTemporaria: null, convite: true }, { email: 'carla@x.com', senhaTemporaria: null, convite: true }]))
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ depois: expect.objectContaining({ email: 'ana@x.com', convite: true }) }))
    expect(JSON.stringify(mocks.recordAudit.mock.calls)).not.toContain('senhaTemporaria')
    expect(mocks.inviteInBackground).toHaveBeenCalledTimes(1)
    expect((mocks.inviteInBackground.mock.calls[0] as unknown[])[0]).toEqual(expect.arrayContaining(['auth-ana@x.com', 'auth-carla@x.com']))
    expect((mocks.inviteInBackground.mock.calls[0] as unknown[])[1]).toMatchObject({ userId: 'u1' })
  })

  it('convite indisponível → recusa o lote antes de criar qualquer conta, na revisão e no envio', async () => {
    mocks.admin.assertInviteAvailable.mockRejectedValue(new DomainError(409, 'A integração SMTP não tem host configurado.', 'INVITE_UNAVAILABLE'))
    await expect(reviewBatch({ ...input, acesso: 'convite' }, caller)).rejects.toMatchObject({ status: 409, code: 'INVITE_UNAVAILABLE' })
    await expect(createBatch({ ...input, acesso: 'convite' }, caller)).rejects.toMatchObject({ status: 409, code: 'INVITE_UNAVAILABLE' })
    expect(mocks.admin.createAccountWithProfile).not.toHaveBeenCalled()
    expect(mocks.inviteInBackground).not.toHaveBeenCalled()
  })

  it('senha temporária não dispara convite; cada conta criada recebe a confirmação de cadastro (sem a senha)', async () => {
    await createBatch(input, caller)
    expect(mocks.inviteInBackground).not.toHaveBeenCalled()
    // Uma chamada só, depois do loop, com as contas criadas (o helper envia poucas por vez).
    expect(mocks.notifyAccountCreated).toHaveBeenCalledTimes(1)
    expect(mocks.notifyAccountCreated.mock.calls[0]![0]).toEqual(
      expect.arrayContaining([
        { accountId: 'auth-ana@x.com', nome: 'Ana Souza', email: 'ana@x.com', actorId: 'u1' },
        { accountId: 'auth-carla@x.com', nome: 'Carla Dias', email: 'carla@x.com', actorId: 'u1' },
      ]),
    )
    expect(JSON.stringify(mocks.notifyAccountCreated.mock.calls)).not.toContain(SENHA)
  })

  it('no convite, a confirmação de cadastro não sai (o convite é o e-mail)', async () => {
    await createBatch({ ...input, acesso: 'convite' }, caller)
    expect(mocks.notifyAccountCreated).not.toHaveBeenCalled()
  })
})

describe('tentar de novo', () => {
  it('cadastra de novo só quem ainda não está no CRM', async () => {
    mocks.userFind.mockResolvedValue([{ email: 'dani@x.com' }])
    const pessoas = [
      { nome: 'Ana Souza', email: 'ana@x.com', telefone: '5544999990001' },
      { nome: 'Dani Reis', email: 'dani@x.com', telefone: '5544999990005' },
    ]
    const result = await retryBatch({ pessoas, cargos: [CARGO], empresas }, caller)
    expect(mocks.admin.createAccountWithProfile).toHaveBeenCalledTimes(1)
    expect(mocks.admin.createAccountWithProfile).toHaveBeenCalledWith({ nome: 'Ana Souza', email: 'ana@x.com', telefone: '5544999990001', ativo: true, senha: SENHA }, assignment, caller)
    expect(result.criados).toEqual([{ email: 'ana@x.com', senhaTemporaria: SENHA, convite: false }])
    expect(result.jaCadastrados).toEqual(['dani@x.com'])
  })
})
