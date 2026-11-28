import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  doc: vi.fn(),
  updateOne: vi.fn(),
  recordAudit: vi.fn(),
  publish: vi.fn(),
  uploadFile: vi.fn(),
  deleteFile: vi.fn(),
  dbConnect: vi.fn(),
}))

vi.mock('@/lib/db', () => ({ dbConnect: mocks.dbConnect }))
vi.mock('@/lib/db/models/PlatformTheme', () => ({
  PLATFORM_THEME_ID: 'global',
  PlatformTheme: { findById: () => ({ lean: () => mocks.doc() }), updateOne: mocks.updateOne },
}))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/pusher/channels', () => ({ publishToChannels: mocks.publish }))
vi.mock('@/lib/storage/s3', () => ({ uploadFile: mocks.uploadFile, deleteFile: mocks.deleteFile, headFile: vi.fn() }))
// ZC-71: o serviço roda pelo módulo `@nandobfer/integracoes/tema`; a central fica em memória com as injeções do CRM.
vi.mock('@/lib/integrations/runtime', () => ({}))
vi.mock('@/lib/logger', () => {
  const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn() }
  return { logger: log, loggerFor: () => log }
})

import type { IntegrationDefinition } from '@nandobfer/integracoes'
import { createTestRuntime } from '@nandobfer/integracoes/testing'
import { temaServer } from '@nandobfer/integracoes/tema/server'
import { INTEGRATIONS } from '@/lib/integrations/catalog'
import { TEMA_MODULE_OPTIONS } from '@/features/platform-theme/services/module'
import {
  getPlatformAssetFile,
  getPlatformThemeSettings,
  getPlatformThemeState,
  resetPlatformAsset,
  updatePlatformThemeColor,
  uploadPlatformAsset,
} from '@/features/platform-theme/services/platform-theme-service'

const actor = { userId: 'u1', authId: 'u1' }
const when = new Date('2026-11-20T10:00:00.000Z')

beforeEach(() => {
  vi.clearAllMocks()
  createTestRuntime({
    integrations: INTEGRATIONS as unknown as IntegrationDefinition[],
    adapters: [temaServer(TEMA_MODULE_OPTIONS)],
    overrides: { audit: async (entry) => void mocks.recordAudit(entry) },
  })
  mocks.doc.mockResolvedValue({ _id: 'global', primaria: '#2196F3', version: 2, assets: { logoNome: { key: 'platform/brand/logoNome-1.webp', contentType: 'image/webp', atualizadoEm: when } } })
  mocks.updateOne.mockResolvedValue({ matchedCount: 1, upsertedCount: 0 })
})

describe('leitura do tema da plataforma', () => {
  it('estado do layout: a cor e a versão de cada arquivo enviado', async () => {
    await expect(getPlatformThemeState()).resolves.toEqual({ primaria: '#2196F3', versions: { logoNome: when.toISOString() } })
  })

  it('banco fora do ar: tema de fábrica, sem derrubar a página', async () => {
    mocks.dbConnect.mockRejectedValueOnce(new Error('sem banco'))
    await expect(getPlatformThemeState()).resolves.toEqual({ primaria: null, versions: {} })
  })

  it('configurações: cada arquivo com a URL (enviado ou de fábrica) e se foi personalizado', async () => {
    const settings = await getPlatformThemeSettings()
    expect(settings).toMatchObject({ primaria: '#2196F3', version: 2 })
    expect(settings.assets.logoNome).toEqual({ url: `/api/platform-theme/assets/logoNome?v=${encodeURIComponent(when.toISOString())}`, personalizado: true, atualizadoEm: when.toISOString() })
    expect(settings.assets.logoNomeClaro).toEqual({ url: null, personalizado: false, atualizadoEm: null })
    expect(settings.assets.icone).toMatchObject({ url: '/brand/zaturno-favicon-512.png', personalizado: false })
    await expect(getPlatformAssetFile('logoNome')).resolves.toEqual({ key: 'platform/brand/logoNome-1.webp', contentType: 'image/webp' })
    await expect(getPlatformAssetFile('icone')).resolves.toBeNull()
  })
})

describe('salvar a cor', () => {
  it('troca com versão otimista, audita antes/depois e avisa todos em tempo real', async () => {
    await expect(updatePlatformThemeColor({ primaria: '#E53935', version: 2 }, actor)).resolves.toEqual({ primaria: '#E53935', version: 3 })
    expect(mocks.updateOne).toHaveBeenCalledWith({ _id: 'global', version: 2 }, expect.objectContaining({ $inc: { version: 1 } }))
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'TemaPlataforma', antes: { primaria: '#2196F3' }, depois: { primaria: '#E53935' } }))
    expect(mocks.publish).toHaveBeenCalledWith(['private-platform-theme'], 'platform-theme-updated', { version: 3 })
  })

  it('primeira gravação (sem documento) cria com versão 1; null volta à cor de fábrica', async () => {
    mocks.doc.mockResolvedValue(null)
    mocks.updateOne.mockResolvedValue({ matchedCount: 0, upsertedCount: 1 })
    await expect(updatePlatformThemeColor({ primaria: null, version: 0 }, actor)).resolves.toEqual({ primaria: null, version: 1 })
  })

  it('versão antiga ou corrida: 409, sem auditoria nem aviso', async () => {
    await expect(updatePlatformThemeColor({ primaria: '#E53935', version: 1 }, actor)).rejects.toMatchObject({ status: 409, code: 'VERSION_CONFLICT' })
    mocks.updateOne.mockResolvedValue({ matchedCount: 0, upsertedCount: 0 })
    await expect(updatePlatformThemeColor({ primaria: '#E53935', version: 2 }, actor)).rejects.toMatchObject({ status: 409 })
    expect(mocks.recordAudit).not.toHaveBeenCalled()
    expect(mocks.publish).not.toHaveBeenCalled()
  })

  it('falha do tempo real não desfaz a gravação', async () => {
    mocks.publish.mockRejectedValueOnce(new Error('pusher fora'))
    await expect(updatePlatformThemeColor({ primaria: '#E53935', version: 2 }, actor)).resolves.toMatchObject({ version: 3 })
  })
})

describe('arquivos de marca', () => {
  const file = (type: string, size = 10) => new File([new Uint8Array(size)], 'logo', { type })

  it('envia para platform/brand/, apaga o anterior, audita e avisa', async () => {
    await uploadPlatformAsset('logoNome', file('image/png'), actor)
    const key = mocks.uploadFile.mock.calls[0]![0] as string
    expect(key).toMatch(/^platform\/brand\/logoNome-\d+\.png$/)
    expect(mocks.updateOne).toHaveBeenCalledWith({ _id: 'global' }, expect.objectContaining({ $set: expect.objectContaining({ 'assets.logoNome': expect.objectContaining({ key, contentType: 'image/png' }) }) }), { upsert: true })
    expect(mocks.deleteFile).toHaveBeenCalledWith('platform/brand/logoNome-1.webp')
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'TemaPlataforma', antes: { logoNome: 'platform/brand/logoNome-1.webp' }, depois: { logoNome: key } }))
    // A versão é só da cor: enviar um arquivo não a muda (a cor pendente de outra tela continua salvável).
    expect(mocks.updateOne.mock.calls[0]![1]).not.toHaveProperty('$inc')
    expect(mocks.publish).toHaveBeenCalledWith(['private-platform-theme'], 'platform-theme-updated', expect.any(Object))
  })

  it('formato não aceito ou acima de 1 MB: 400, nada é gravado', async () => {
    await expect(uploadPlatformAsset('icone', file('image/gif'), actor)).rejects.toMatchObject({ status: 400, code: 'INVALID_ASSET' })
    await expect(uploadPlatformAsset('icone', file('image/png', 1024 * 1024 + 1), actor)).rejects.toMatchObject({ status: 400, code: 'INVALID_ASSET' })
    expect(mocks.uploadFile).not.toHaveBeenCalled()
    expect(mocks.updateOne).not.toHaveBeenCalled()
  })

  it('restaurar o padrão: apaga o enviado do storage e grava null', async () => {
    await resetPlatformAsset('logoNome', actor)
    expect(mocks.updateOne).toHaveBeenCalledWith({ _id: 'global' }, expect.objectContaining({ $set: expect.objectContaining({ 'assets.logoNome': null }) }), { upsert: true })
    expect(mocks.deleteFile).toHaveBeenCalledWith('platform/brand/logoNome-1.webp')
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ depois: { logoNome: null } }))
  })
})
