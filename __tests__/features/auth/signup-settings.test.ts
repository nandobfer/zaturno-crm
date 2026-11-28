import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ settings: vi.fn(), updateOne: vi.fn(), roles: vi.fn(), recordAudit: vi.fn() }))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/AuthSettings', () => ({
  AUTH_SETTINGS_ID: 'global',
  AuthSettings: { findById: () => ({ lean: () => mocks.settings() }), updateOne: mocks.updateOne },
}))
vi.mock('@/lib/db/models/Role', () => ({ Role: { find: () => ({ lean: () => mocks.roles() }) } }))
vi.mock('@/lib/db/models/RoleHierarchy', () => ({ comPosicao: async (rows: unknown[]) => rows }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))

import { getDefaultRoleId, getSignupSettings, isSignupAvailable, signupRoleIds, updateSignupSettings } from '@/features/auth/services/signup-settings'
import { currentLegalVersion } from '@/lib/auth/terms'
import { buildAuthContext } from '@/lib/auth/context'
import { makeRoleRow, makeUser } from '../../helpers/auth'

const ID = { admin: 'a00000000000000000000000', vendedor: 'b00000000000000000000000', diretoria: 'd00000000000000000000000', gerente: 'e00000000000000000000000' }
const row = (slug: keyof typeof ID, overrides: Record<string, unknown> = {}) => makeRoleRow(slug, { _id: ID[slug], ...overrides })
const admin = buildAuthContext(makeUser(['admin'], [], { cargos: [row('admin')] }))
const gerente = buildAuthContext(makeUser(['gerente'], [], { cargos: [row('gerente')] }))

beforeEach(() => {
  vi.clearAllMocks()
  mocks.roles.mockResolvedValue([row('admin'), row('diretoria'), row('gerente'), row('vendedor')])
  mocks.settings.mockResolvedValue({ _id: 'global', defaultRoleId: ID.vendedor, version: 3 })
  mocks.updateOne.mockResolvedValue({ matchedCount: 1, upsertedCount: 0 })
})

describe('perfil padrão dos novos usuários', () => {
  it('perfil padrão válido: o cadastro está aberto', async () => {
    await expect(getDefaultRoleId()).resolves.toBe(ID.vendedor)
    await expect(isSignupAvailable()).resolves.toBe(true)
  })

  it('sem perfil, perfil inativo, removido ou Administrador: cadastro indisponível (503)', async () => {
    for (const settings of [null, { defaultRoleId: null }, { defaultRoleId: 'f00000000000000000000000' }, { defaultRoleId: ID.admin }]) {
      mocks.settings.mockResolvedValue(settings)
      await expect(getDefaultRoleId()).rejects.toMatchObject({ status: 503, code: 'SIGNUP_UNAVAILABLE' })
      await expect(isSignupAvailable()).resolves.toBe(false)
    }
    mocks.settings.mockResolvedValue({ defaultRoleId: ID.vendedor })
    mocks.roles.mockResolvedValue([row('vendedor', { ativo: false })])
    await expect(isSignupAvailable()).resolves.toBe(false)
  })

  it('ZC-9: sem termos publicados, o cadastro fica fechado mesmo com perfil padrão válido (falha fechado)', async () => {
    vi.mocked(currentLegalVersion).mockResolvedValue(0)
    await expect(isSignupAvailable()).resolves.toBe(false)
    await expect(signupRoleIds()).rejects.toMatchObject({ status: 503, code: 'SIGNUP_UNAVAILABLE', message: expect.stringContaining('Termos e privacidade') })
    expect((await getSignupSettings()).termosPublicados).toBe(false)
    vi.mocked(currentLegalVersion).mockResolvedValue(2)
    await expect(isSignupAvailable()).resolves.toBe(true)
    await expect(signupRoleIds()).resolves.toEqual([ID.vendedor])
    expect((await getSignupSettings()).termosPublicados).toBe(true)
    vi.mocked(currentLegalVersion).mockResolvedValue(1)
  })

  it('ZC-9: a exibição (página pública) usa a versão guardada; criar conta lê o banco', async () => {
    vi.mocked(currentLegalVersion).mockClear()
    await isSignupAvailable()
    expect(currentLegalVersion).toHaveBeenCalledWith({ fresh: false })
    vi.mocked(currentLegalVersion).mockClear()
    await signupRoleIds()
    expect(currentLegalVersion).toHaveBeenCalledWith({ fresh: true })
  })

  it('as opções nunca trazem o Administrador nem perfil que alcança todas as empresas (ZC-11)', async () => {
    mocks.roles.mockResolvedValue([row('admin'), row('diretoria', { escopos: [] }), row('gerente'), row('vendedor')])
    const settings = await getSignupSettings()
    expect(settings).toMatchObject({ defaultRoleId: ID.vendedor, version: 3 })
    const ids = settings.roleOptions.map((option) => option.id)
    expect(ids).not.toContain(ID.admin)
    expect(ids).not.toContain(ID.diretoria)
    expect(ids).toContain(ID.vendedor)
  })

  it('ZC-11: perfil padrão salvo que não restringe o escopo empresa fecha o cadastro (503)', async () => {
    mocks.roles.mockResolvedValue([row('vendedor', { escopos: [] })])
    await expect(getDefaultRoleId()).rejects.toMatchObject({ status: 503, code: 'SIGNUP_UNAVAILABLE' })
    await expect(isSignupAvailable()).resolves.toBe(false)
  })
})

describe('salvar o perfil padrão', () => {
  it('troca com versão otimista e audita antes/depois', async () => {
    await expect(updateSignupSettings({ defaultRoleId: ID.gerente, version: 3 }, admin)).resolves.toEqual({ defaultRoleId: ID.gerente, version: 4 })
    expect(mocks.updateOne).toHaveBeenCalledWith({ _id: 'global', version: 3 }, expect.objectContaining({ $inc: { version: 1 } }))
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ acao: 'ATUALIZAR', antes: { defaultRoleId: ID.vendedor }, depois: { defaultRoleId: ID.gerente, origem: 'perfix' } }))
  })

  it('primeira configuração (sem documento) e fechar o cadastro (null)', async () => {
    mocks.settings.mockResolvedValue(null)
    mocks.updateOne.mockResolvedValue({ matchedCount: 0, upsertedCount: 1 })
    await expect(updateSignupSettings({ defaultRoleId: null, version: 0 }, admin)).resolves.toEqual({ defaultRoleId: null, version: 1 })
    expect(mocks.updateOne).toHaveBeenCalledWith({ _id: 'global' }, expect.objectContaining({ $setOnInsert: expect.objectContaining({ defaultRoleId: null, version: 1 }) }), { upsert: true })
  })

  it('Administrador como padrão → 400; perfil acima do de quem salva → 403', async () => {
    await expect(updateSignupSettings({ defaultRoleId: ID.admin, version: 3 }, admin)).rejects.toMatchObject({ status: 400 })
    await expect(updateSignupSettings({ defaultRoleId: ID.diretoria, version: 3 }, gerente)).rejects.toMatchObject({ status: 403 })
    expect(mocks.updateOne).not.toHaveBeenCalled()
  })

  it('ZC-11: perfil sem a restrição de escopo empresa como padrão → 400 INVALID_ROLE, sem gravar', async () => {
    mocks.roles.mockResolvedValue([row('admin'), row('gerente', { escopos: [] })])
    await expect(updateSignupSettings({ defaultRoleId: ID.gerente, version: 3 }, admin)).rejects.toMatchObject({ status: 400, code: 'INVALID_ROLE', message: expect.stringContaining('restrinja o escopo empresa') })
    expect(mocks.updateOne).not.toHaveBeenCalled()
  })

  it('outra pessoa salvou antes → 409, sem gravar', async () => {
    await expect(updateSignupSettings({ defaultRoleId: ID.gerente, version: 2 }, admin)).rejects.toMatchObject({ status: 409, code: 'VERSION_CONFLICT' })
    mocks.updateOne.mockResolvedValue({ matchedCount: 0 })
    await expect(updateSignupSettings({ defaultRoleId: ID.gerente, version: 3 }, admin)).rejects.toMatchObject({ status: 409 })
    expect(mocks.recordAudit).not.toHaveBeenCalled()
  })
})
