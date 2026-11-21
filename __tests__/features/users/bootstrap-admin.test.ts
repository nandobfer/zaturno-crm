import { beforeEach, describe, expect, it, vi } from 'vitest'

const { mocks, lean } = vi.hoisted(() => ({
  lean: (fn: (...a: unknown[]) => unknown) => (...args: unknown[]) => ({ lean: () => fn(...args) }),
  mocks: {
  roleFindOne: vi.fn(),
  companyFindOne: vi.fn(),
  userFindOne: vi.fn(),
  userUpsert: vi.fn(),
  branchFind: vi.fn(),
  regionFind: vi.fn(),
  recordAudit: vi.fn(),
  storeGet: vi.fn(),
  storeSet: vi.fn(),
  },
}))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/Role', () => ({ Role: { findOne: lean(mocks.roleFindOne) } }))
vi.mock('@/lib/db/models/Company', () => ({ Company: { findOne: lean(mocks.companyFindOne) } }))
vi.mock('@/lib/db/models/User', () => ({
  User: {
    findOne: (...args: unknown[]) => ({ select: () => ({ lean: () => mocks.userFindOne(...args) }) }),
    findOneAndUpdate: lean(mocks.userUpsert),
  },
}))
vi.mock('@/lib/db/models/Branch', () => ({ Branch: { find: (...args: unknown[]) => ({ select: () => ({ lean: () => mocks.branchFind(...args) }) }) } }))
vi.mock('@/lib/db/models/Region', () => ({ Region: { find: (...args: unknown[]) => ({ select: () => ({ lean: () => mocks.regionFind(...args) }) }) } }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/auth/password', () => ({ hashPassword: async (senha: string) => `hash:${senha}` }))
vi.mock('@/lib/auth/assignment-store', () => ({ createMongoAssignmentStore: () => ({ get: mocks.storeGet, set: mocks.storeSet }) }))

import { bootstrapAdmin, provisionUser, replaceMongoHost } from '@/features/users/services/bootstrap-admin'

describe('--mongohost (troca só o host do MONGODB_URI)', () => {
  it('mantém credenciais, porta, banco e opções e força directConnection', () => {
    expect(replaceMongoHost('mongodb://u:p%40ss@devteam-mongo:27017/crm?authSource=admin', '127.0.0.1')).toBe(
      'mongodb://u:p%40ss@127.0.0.1:27017/crm?authSource=admin&directConnection=true',
    )
  })

  it('aceita host:porta, URI sem porta/banco e replica set', () => {
    expect(replaceMongoHost('mongodb://devteam-mongo/crm', 'localhost:27018')).toBe('mongodb://localhost:27018/crm?directConnection=true')
    expect(replaceMongoHost('mongodb://a:27017,b:27017/crm?replicaSet=rs0', '127.0.0.1')).toBe(
      'mongodb://127.0.0.1:27017/crm?replicaSet=rs0&directConnection=true',
    )
  })

  it('recusa host inválido e URI mongodb+srv', () => {
    expect(() => replaceMongoHost('mongodb://x/crm', 'a/b')).toThrow('--mongohost inválido')
    expect(() => replaceMongoHost('mongodb+srv://u:p@cluster.x.net/crm', '127.0.0.1')).toThrow('mongodb+srv')
  })
})

const ADMIN = 'adadadadadadadadadadadad'
const SENHA = 'S3nhaForte!'
const COMPANY = 'aaaaaaaaaaaaaaaaaaaaaaaa'
const EMPTY = { roles: [], extra: { empresas: [] } }

/** Usuário que já existe com o e-mail (perfil e atribuição). */
function existing(atribuicao: unknown = EMPTY, nome = 'Bia') {
  mocks.userFindOne.mockResolvedValue({ _id: 'mongo-old', authId: 'auth_old', nome })
  mocks.userUpsert.mockResolvedValue({ _id: 'mongo-old', authId: 'auth_old' })
  mocks.storeGet.mockResolvedValue(atribuicao)
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.roleFindOne.mockResolvedValue({ _id: ADMIN, slug: 'admin' })
  mocks.companyFindOne.mockResolvedValue({ _id: COMPANY, slug: 'acme' })
  mocks.userFindOne.mockResolvedValue(null)
  mocks.userUpsert.mockImplementation(async (_filter: unknown, update: { $setOnInsert?: { authId: string } }) => ({ _id: 'mongo-1', authId: update.$setOnInsert?.authId }))
  mocks.storeGet.mockResolvedValue(EMPTY)
  mocks.storeSet.mockResolvedValue(undefined)
})

describe('bootstrap do administrador (Mongo, sem webhook)', () => {
  it('cria a conta com a senha (authId = _id) e grava o Administrador na atribuição', async () => {
    const result = await bootstrapAdmin({ email: ' ADMIN@x.com ', firstName: 'Ana', lastName: 'Souza', telefone: '(41) 99999-9999', senha: SENHA, companySlug: 'acme' })
    const [filter, update] = mocks.userUpsert.mock.calls[0]!
    expect(filter).toEqual({ email: 'admin@x.com' })
    expect(update.$set).toMatchObject({ email: 'admin@x.com', nome: 'Ana Souza', ativo: true, telefone: '5541999999999' })
    expect(update.$set).not.toHaveProperty('senhaHash')
    expect(update.$setOnInsert.authId).toMatch(/^[a-f0-9]{24}$/)
    expect(String(update.$setOnInsert._id)).toBe(update.$setOnInsert.authId)
    expect(update.$setOnInsert.senhaHash).toBe(`hash:${SENHA}`)
    expect(result.passwordReset).toBe(false)
    expect(JSON.stringify(mocks.recordAudit.mock.calls)).not.toContain(SENHA)
    expect(mocks.storeSet).toHaveBeenCalledWith(update.$setOnInsert.authId, { roles: [ADMIN], extra: { empresas: [{ companyId: COMPANY, filiais: [], regionais: [] }] } })
    expect(result).toMatchObject({ created: true, companyLinked: COMPANY, authId: update.$setOnInsert.authId })
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ acao: 'CRIAR', entidade: 'Usuario' }))
  })

  it('idempotente: usuário existente mantém cargos e vínculos e só ganha o Administrador (e volta a ficar ativo)', async () => {
    existing({ roles: ['r-gerente'], extra: { empresas: [{ companyId: COMPANY, filiais: [] }] } })
    const result = await bootstrapAdmin({ email: 'bia@x.com', companySlug: 'acme' })
    expect(mocks.storeGet).toHaveBeenCalledWith('auth_old')
    expect(mocks.storeSet).toHaveBeenCalledWith('auth_old', { roles: ['r-gerente', ADMIN], extra: { empresas: [{ companyId: COMPANY, filiais: [], regionais: [] }] } })
    expect(mocks.userUpsert.mock.calls[0]?.[1].$set).toMatchObject({ nome: 'Bia', ativo: true })
    expect(result.created).toBe(false)
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ acao: 'ATUALIZAR', antes: { cargos: ['r-gerente'] } }))
  })

  it('erros acionáveis: empresa inexistente, falta de nome e e-mail inválido', async () => {
    mocks.companyFindOne.mockResolvedValue(null)
    await expect(bootstrapAdmin({ email: 'a@x.com', companySlug: 'nao' })).rejects.toThrow('Empresa "nao" não encontrada')
    mocks.companyFindOne.mockResolvedValue({ _id: COMPANY })
    await expect(bootstrapAdmin({ email: 'a@x.com' })).rejects.toThrow(/Informe o nome/)
    await expect(bootstrapAdmin({ email: 'invalido' })).rejects.toThrow('E-mail inválido')
  })

  it('senha: obrigatória para criar e com no mínimo 8 caracteres', async () => {
    await expect(bootstrapAdmin({ email: 'a@x.com', firstName: 'Ana', telefone: '41999999999' })).rejects.toThrow(/Informe a senha/)
    await expect(bootstrapAdmin({ email: 'a@x.com', firstName: 'Ana', telefone: '41999999999', senha: '1234567' })).rejects.toThrow(/mínimo 8/)
    expect(mocks.userUpsert).not.toHaveBeenCalled()
  })

  it('rodar de novo sem senha não duplica nem troca a senha; com senha, redefine de propósito', async () => {
    existing()
    const semSenha = await bootstrapAdmin({ email: 'bia@x.com' })
    const update = mocks.userUpsert.mock.calls[0]![1]
    expect(update.$set).not.toHaveProperty('senhaHash')
    expect(update.$setOnInsert).not.toHaveProperty('senhaHash')
    expect(semSenha).toMatchObject({ created: false, passwordReset: false })

    const comSenha = await bootstrapAdmin({ email: 'bia@x.com', senha: 'Nov4Senha!' })
    expect(mocks.userUpsert.mock.calls[1]![1].$set).toMatchObject({ senhaHash: 'hash:Nov4Senha!' })
    expect(comSenha).toMatchObject({ created: false, passwordReset: true })
    expect(mocks.recordAudit).toHaveBeenLastCalledWith(expect.objectContaining({ depois: expect.objectContaining({ senhaRedefinida: true }) }))
  })

  it('celular: obrigatório para criar o usuário e validado com DDD', async () => {
    await expect(bootstrapAdmin({ email: 'a@x.com', firstName: 'Ana' })).rejects.toThrow(/Informe o celular/)
    await expect(bootstrapAdmin({ email: 'a@x.com', firstName: 'Ana', telefone: '1234' })).rejects.toThrow('Celular inválido')
    expect(mocks.userUpsert).not.toHaveBeenCalled()
  })

  it('usuário existente: só atualiza o celular do CRM', async () => {
    existing()
    await bootstrapAdmin({ email: 'bia@x.com', telefone: '41988887777' })
    expect(mocks.userUpsert.mock.calls[0]?.[1].$set).toMatchObject({ telefone: '5541988887777' })
  })
})

const VENDEDOR = 'bbbbbbbbbbbbbbbbbbbbbbbb'
const FILIAL = 'cccccccccccccccccccccccc'

describe('cadastro de usuário (scripts/cadastrar-usuario.ts)', () => {
  beforeEach(() => {
    mocks.roleFindOne.mockResolvedValue({ _id: VENDEDOR, slug: 'vendedor', nome: 'Vendedor', escopos: ['empresa', 'filial', 'carteira'] })
    mocks.branchFind.mockResolvedValue([{ _id: FILIAL, codigo: '001' }])
  })

  it('cria o usuário com o perfil, a empresa e as filiais pelo código', async () => {
    const result = await provisionUser({ email: 'vend@x.com', firstName: 'Ana', telefone: '41999999999', senha: SENHA, role: 'Vendedor', companySlug: 'acme', branchCodes: [' 001 '], origem: 'cadastrar-usuario' })
    expect(mocks.userUpsert.mock.calls[0]?.[1].$set).toMatchObject({ email: 'vend@x.com', nome: 'Ana' })
    expect(mocks.branchFind).toHaveBeenCalledWith({ companyId: COMPANY, codigo: { $in: ['001'] } })
    expect(mocks.storeSet).toHaveBeenCalledWith(result.authId, { roles: [VENDEDOR], extra: { empresas: [{ companyId: COMPANY, filiais: [FILIAL], regionais: [] }] } })
    expect(result).toMatchObject({ created: true, roleName: 'Vendedor', branchScopeEmpty: false })
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ depois: expect.objectContaining({ origem: 'cadastrar-usuario', filiais: [FILIAL] }) }))
  })

  it('usuário existente na mesma empresa: soma perfil e filiais ao que já tinha', async () => {
    existing({ roles: ['r-gerente'], extra: { empresas: [{ companyId: COMPANY, filiais: ['dddddddddddddddddddddddd'] }] } })
    await provisionUser({ email: 'bia@x.com', role: 'vendedor', companySlug: 'acme', branchCodes: ['001'], origem: 'cadastrar-usuario' })
    expect(mocks.storeSet).toHaveBeenCalledWith('auth_old', {
      roles: ['r-gerente', VENDEDOR],
      extra: { empresas: [{ companyId: COMPANY, filiais: ['dddddddddddddddddddddddd', FILIAL], regionais: [] }] },
    })
  })

  it('--todas-filiais: vincula todas as regionais e filiais da empresa', async () => {
    const REGIONAL = 'eeeeeeeeeeeeeeeeeeeeeeee'
    mocks.regionFind.mockResolvedValue([{ _id: REGIONAL }])
    const result = await provisionUser({ email: 'vend@x.com', firstName: 'Ana', telefone: '41999999999', senha: SENHA, role: 'vendedor', companySlug: 'acme', allBranches: true, origem: 'cadastrar-usuario' })
    expect(mocks.branchFind).toHaveBeenCalledWith({ companyId: COMPANY })
    expect(mocks.regionFind).toHaveBeenCalledWith({ companyId: COMPANY })
    expect(mocks.storeSet).toHaveBeenCalledWith(result.authId, { roles: [VENDEDOR], extra: { empresas: [{ companyId: COMPANY, filiais: [FILIAL], regionais: [REGIONAL] }] } })
    expect(result).toMatchObject({ linkedBranches: 1, linkedRegions: 1, branchScopeEmpty: false })
  })

  it('avisa quando o perfil restringe por filial e o usuário ficou sem filial', async () => {
    const result = await provisionUser({ email: 'vend@x.com', firstName: 'Ana', telefone: '41999999999', senha: SENHA, role: 'vendedor', companySlug: 'acme', origem: 'cadastrar-usuario' })
    expect(result.branchScopeEmpty).toBe(true)
    expect(mocks.branchFind).not.toHaveBeenCalled()
  })

  it('sem empresa: cria o usuário só com o perfil, sem vínculo de empresa', async () => {
    const result = await provisionUser({ email: 'vend@x.com', firstName: 'Ana', telefone: '41999999999', senha: SENHA, role: 'vendedor', origem: 'cadastrar-usuario' })
    expect(mocks.companyFindOne).not.toHaveBeenCalled()
    expect(mocks.branchFind).not.toHaveBeenCalled()
    expect(mocks.storeSet).toHaveBeenCalledWith(result.authId, { roles: [VENDEDOR], extra: { empresas: [] } })
    expect(result).toMatchObject({ companyLinked: null, linkedBranches: 0, linkedRegions: 0, branchScopeEmpty: false })
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ depois: expect.objectContaining({ empresa: null, origem: 'cadastrar-usuario' }) }))
  })

  it('sem empresa: filiais continuam exigindo a empresa, sem gravar nada', async () => {
    await expect(provisionUser({ email: 'a@x.com', firstName: 'A', role: 'vendedor', branchCodes: ['001'], origem: 't' })).rejects.toThrow('Informe a empresa das filiais')
    await expect(provisionUser({ email: 'a@x.com', firstName: 'A', role: 'vendedor', allBranches: true, origem: 't' })).rejects.toThrow('Informe a empresa das filiais')
    expect(mocks.userUpsert).not.toHaveBeenCalled()
  })

  it('erros acionáveis, sem gravar nada: perfil inexistente ou inativo e filial fora da empresa', async () => {
    mocks.roleFindOne.mockResolvedValueOnce(null)
    await expect(provisionUser({ email: 'a@x.com', firstName: 'A', role: 'nao', companySlug: 'acme', origem: 't' })).rejects.toThrow('Perfil "nao" não encontrado')
    mocks.roleFindOne.mockResolvedValueOnce({ _id: VENDEDOR, nome: 'Vendedor', ativo: false })
    await expect(provisionUser({ email: 'a@x.com', firstName: 'A', role: 'vendedor', companySlug: 'acme', origem: 't' })).rejects.toThrow('inativo')
    await expect(provisionUser({ email: 'a@x.com', firstName: 'A', role: 'vendedor', companySlug: 'acme', branchCodes: ['001', '999'], origem: 't' })).rejects.toThrow('999')
    expect(mocks.userUpsert).not.toHaveBeenCalled()
    expect(mocks.storeSet).not.toHaveBeenCalled()
  })
})
