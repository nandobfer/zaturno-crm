import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * "Meu perfil" (#298): nome e celular (só no Mongo) e foto por URL assinada, sempre do próprio
 * usuário e com auditoria.
 */

const { mocks } = vi.hoisted(() => ({
  mocks: {
    profile: null as Record<string, unknown> | null,
    updateOne: vi.fn(),
    recordAudit: vi.fn(),
    getUploadUrl: vi.fn(),
    headFile: vi.fn(),
    deleteFile: vi.fn(),
  },
}))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/User', () => ({
  User: {
    findById: () => ({ select: () => ({ lean: async () => mocks.profile }) }),
    updateOne: mocks.updateOne,
  },
}))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/storage/s3', () => ({ getUploadUrl: mocks.getUploadUrl, headFile: mocks.headFile, deleteFile: mocks.deleteFile }))
vi.mock('@/lib/companies/logo', () => ({ getCompanyLogoUrl: async (key: string) => (key ? `https://cdn/${key}` : null) }))

import { confirmMyPhoto, presignMyPhoto, removeMyPhoto, updateMyProfile } from '@/features/users/services/profile-service'
import { myProfileSchema } from '@/features/users/schemas'

const USER_ID = 'aaaaaaaaaaaaaaaaaaaaaaaa'
const actor = { userId: USER_ID, authId: 'auth_ana' }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.profile = { _id: USER_ID, authId: 'auth_ana', nome: 'Ana', telefone: '5544999990000', fotoKey: '' }
  mocks.deleteFile.mockResolvedValue(undefined)
})

describe('updateMyProfile', () => {
  it('grava nome e celular só no Mongo e audita antes e depois', async () => {
    const result = await updateMyProfile(actor, { nome: 'Ana Souza', telefone: '5544988887777' })

    expect(result).toEqual({ nome: 'Ana Souza', telefone: '5544988887777' })
    expect(mocks.updateOne).toHaveBeenCalledWith({ _id: USER_ID }, { $set: { telefone: '5544988887777' } })
    expect(mocks.updateOne).toHaveBeenCalledWith({ _id: USER_ID }, { $set: { nome: 'Ana Souza' } })
    expect(mocks.recordAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        entidade: 'Usuario',
        entidadeId: USER_ID,
        acao: 'ATUALIZAR',
        antes: { telefone: '5544999990000', nome: 'Ana' },
        depois: { telefone: '5544988887777', nome: 'Ana Souza' },
      }),
    )
  })

  it('regressão: celular novo salva direto, sem exigir confirmação por SMS', async () => {
    await expect(updateMyProfile(actor, { nome: 'Ana', telefone: '5544988887777' })).resolves.toEqual({ nome: 'Ana', telefone: '5544988887777' })
    expect(mocks.updateOne).toHaveBeenCalledTimes(1)
  })

  it('sem mudança não grava nada nem audita', async () => {
    await updateMyProfile(actor, { nome: 'Ana', telefone: '5544999990000' })
    expect(mocks.updateOne).not.toHaveBeenCalled()
    expect(mocks.recordAudit).not.toHaveBeenCalled()
  })

  it('o schema exige nome e celular com DDD', () => {
    expect(myProfileSchema.safeParse({ nome: 'A', telefone: '(44) 99999-0000' }).success).toBe(false)
    expect(myProfileSchema.safeParse({ nome: 'Ana', telefone: '4433334444' }).success).toBe(false)
    expect(myProfileSchema.parse({ nome: 'Ana', telefone: '(44) 99999-0000' })).toEqual({ nome: 'Ana', telefone: '5544999990000' })
  })
})

describe('foto do perfil', () => {
  it('presign gera a chave do próprio usuário com a extensão do tipo', async () => {
    mocks.getUploadUrl.mockResolvedValue('https://bucket/put')
    const { key, uploadUrl } = await presignMyPhoto(actor, { acao: 'presign', mimeType: 'image/webp', tamanho: 1000 })
    expect(key).toMatch(new RegExp(`^users/${USER_ID}/foto-\\d+\\.webp$`))
    expect(uploadUrl).toBe('https://bucket/put')
    expect(mocks.getUploadUrl).toHaveBeenCalledWith(key, 'image/webp', 900, 'browser', 1000)
  })

  it('confirm grava a chave, apaga a foto anterior e devolve a URL assinada', async () => {
    mocks.profile = { ...mocks.profile, fotoKey: `users/${USER_ID}/foto-1.png` }
    mocks.headFile.mockResolvedValue({ contentLength: 2048, contentType: 'image/jpeg' })
    const key = `users/${USER_ID}/foto-2.jpg`

    const result = await confirmMyPhoto(actor, { acao: 'confirm', key })

    expect(result).toEqual({ fotoUrl: `https://cdn/${key}` })
    expect(mocks.updateOne).toHaveBeenCalledWith({ _id: USER_ID }, { $set: { fotoKey: key } })
    expect(mocks.deleteFile).toHaveBeenCalledWith(`users/${USER_ID}/foto-1.png`)
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ antes: { foto: 'enviada' }, depois: { foto: 'trocada' } }))
  })

  it.each([
    ['de outro usuário', 'users/bbbbbbbbbbbbbbbbbbbbbbbb/foto-1.jpg'],
    ['fora do prefixo', 'companies/x/logo-1.png'],
    ['com ..', `users/${USER_ID}/foto-../../x.png`],
  ])('confirm recusa chave %s (400) sem tocar o banco', async (_caso, key) => {
    await expect(confirmMyPhoto(actor, { acao: 'confirm', key })).rejects.toMatchObject({ status: 400, code: 'INVALID_KEY' })
    expect(mocks.updateOne).not.toHaveBeenCalled()
  })

  it('confirm recusa arquivo com tipo ou tamanho fora da regra e apaga o enviado (422)', async () => {
    mocks.headFile.mockResolvedValue({ contentLength: 6 * 1024 * 1024, contentType: 'image/png' })
    const key = `users/${USER_ID}/foto-3.png`
    await expect(confirmMyPhoto(actor, { acao: 'confirm', key })).rejects.toMatchObject({ status: 422, code: 'FILE_INVALID' })
    expect(mocks.deleteFile).toHaveBeenCalledWith(key)
    expect(mocks.updateOne).not.toHaveBeenCalled()
  })

  it('remover limpa a chave e apaga o arquivo', async () => {
    mocks.profile = { ...mocks.profile, fotoKey: `users/${USER_ID}/foto-1.png` }
    await removeMyPhoto(actor)
    expect(mocks.updateOne).toHaveBeenCalledWith({ _id: USER_ID }, { $set: { fotoKey: '' } })
    expect(mocks.deleteFile).toHaveBeenCalledWith(`users/${USER_ID}/foto-1.png`)
  })
})
