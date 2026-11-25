import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import mongoose, { Types } from 'mongoose'

/**
 * Documento opcional do cliente (ZC-43) contra um MongoDB REAL: o mock não reproduz o índice único parcial nem a troca
 * do índice antigo. Só roda com `MONGODB_TEST_URI` (ex.: `mongodb://127.0.0.1:27017/?directConnection=true`); usa um
 * banco descartável com nome exclusivo e apaga-o ao final. No CI, sem a variável, fica pulado.
 */

const URI = process.env.MONGODB_TEST_URI

vi.mock('@/lib/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))

import { Client } from '@/lib/db/models/Client'
import { CLIENT_DOCUMENT_INDEX, migrateClientDocumentIndex } from '@/lib/db/migrations/client-optional-document'
import { branchErpIndexMigration } from '@/lib/db/migrations/branch-erp-index'

const companyId = new Types.ObjectId()
const raw = (extra: Record<string, unknown>) => ({ companyId, razaoSocial: 'Cliente', ...extra })

describe.skipIf(!URI)('índice do documento do cliente no MongoDB real (ZC-43)', () => {
  beforeAll(async () => {
    await mongoose.connect(URI!, { dbName: `zc43_client_document_${Date.now()}_${process.pid}`, autoIndex: false })
  })
  afterAll(async () => {
    if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase()
    await mongoose.disconnect()
  })

  it('o índice legado conta os nulos; a migração troca pelo parcial, o boot segue e só o documento repetido é recusado', async () => {
    const collection = mongoose.connection.db!.collection('clients')
    // Estado de produção antes da ZC-43: índice único sem filtro, com o mesmo nome do novo.
    await collection.createIndex({ companyId: 1, documento: 1 }, { unique: true, name: CLIENT_DOCUMENT_INDEX })
    await collection.insertOne(raw({ documento: null }))
    await expect(collection.insertOne(raw({ documento: null }))).rejects.toMatchObject({ code: 11000 })

    // Sem a migração, o `Client.createIndexes()` do boot (branch-erp-index) falha com o índice antigo.
    await expect(branchErpIndexMigration.run()).rejects.toBeTruthy()

    expect(await migrateClientDocumentIndex()).toBe(true)
    const index = (await collection.indexes()).find((item) => item.name === CLIENT_DOCUMENT_INDEX)
    expect(index).toMatchObject({ unique: true, partialFilterExpression: { documento: { $type: 'string' } } })
    // Na ordem do registro, o boot segue.
    await expect(branchErpIndexMigration.run()).resolves.toBeUndefined()
    expect(await migrateClientDocumentIndex()).toBe(false)

    await Client.create({ companyId, razaoSocial: 'Sem documento A', tipoPessoa: 'pj' })
    await Client.create({ companyId, razaoSocial: 'Sem documento B', tipoPessoa: 'pf', documento: null })
    expect(await Client.countDocuments({ companyId, documento: null })).toBe(3)

    await Client.create({ companyId, razaoSocial: 'Com documento', documento: '11222333000181' })
    await expect(Client.create({ companyId, razaoSocial: 'Duplicado', documento: '11222333000181' })).rejects.toMatchObject({ code: 11000 })
    // O mesmo documento em outra empresa continua livre.
    await expect(Client.create({ companyId: new Types.ObjectId(), razaoSocial: 'Outra empresa', documento: '11222333000181' })).resolves.toBeTruthy()
  })
})
