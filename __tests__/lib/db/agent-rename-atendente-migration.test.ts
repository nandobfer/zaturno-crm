import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  aiFind: vi.fn(),
  aiUpdateOne: vi.fn(),
  auditCreate: vi.fn(),
  integrationUpdateMany: vi.fn(),
  quoteUpdateMany: vi.fn(),
  stateUpdateMany: vi.fn(),
  pendingUpdateMany: vi.fn(),
}))
vi.mock('@/lib/db/models/AiFeatureSettings', () => ({ AiFeatureSettings: { find: (...args: unknown[]) => ({ lean: () => mocks.aiFind(...args) }), updateOne: mocks.aiUpdateOne } }))
vi.mock('@/lib/db/models/AuditLog', () => ({ AuditLog: { create: mocks.auditCreate } }))
vi.mock('@/lib/db/models/Integration', () => ({ Integration: { updateMany: mocks.integrationUpdateMany } }))
vi.mock('@/lib/db/models/Quote', () => ({ Quote: { updateMany: mocks.quoteUpdateMany } }))
vi.mock('@/features/engramind/server/models', () => ({ EngramindState: { updateMany: mocks.stateUpdateMany }, PendingWrite: { updateMany: mocks.pendingUpdateMany } }))
vi.mock('@/lib/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))

import {
  agentRenameAtendenteMigration,
  renameAiInstructions,
  renameCronJobLabels,
  renameEngramindLocalData,
  renameInstructions,
  renameQuoteSendAuthors,
} from '@/lib/db/migrations/agent-rename-atendente'
import { DEFAULT_CRON_JOBS } from '@/lib/integrations/catalog'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.aiFind.mockResolvedValue([])
  for (const fn of [mocks.integrationUpdateMany, mocks.quoteUpdateMany, mocks.stateUpdateMany, mocks.pendingUpdateMany]) fn.mockResolvedValue({ modifiedCount: 0 })
})

describe('renomeação do agente nas instruções de IA (ZC-21)', () => {
  it('troca o nome no Agente e a expressão genérica na Leitura de documentos e no Resumo', () => {
    expect(renameInstructions('sales-agent', 'Você é o Agente Vendedor. O Agente Vendedor nunca inventa.')).toBe('Você é o Agente Atendente. O Agente Atendente nunca inventa.')
    expect(renameInstructions('knowledge-reading', 'Base de conhecimento do agente de vendas.')).toBe('Base de conhecimento do agente de atendimento.')
    expect(renameInstructions('summary', 'Você resume textos de um agente de vendas.')).toBe('Você resume textos de um agente de atendimento.')
  })

  it('não muda texto sem o nome antigo nem instruções ausentes', () => {
    expect(renameInstructions('sales-agent', 'Você é o Agente Atendente.')).toBeNull()
    expect(renameInstructions('summary', 'Agente Vendedor')).toBeNull()
    expect(renameInstructions('sales-agent', undefined)).toBeNull()
  })

  it('grava as instruções novas e audita antes/depois', async () => {
    mocks.aiFind.mockResolvedValue([
      { feature: 'sales-agent', settings: { instructions: 'Você é o Agente Vendedor.' } },
      { feature: 'knowledge-reading', settings: { instructions: 'do agente de vendas' } },
    ])
    expect(await renameAiInstructions()).toEqual(['sales-agent', 'knowledge-reading'])
    expect(mocks.aiUpdateOne).toHaveBeenCalledWith({ feature: 'sales-agent' }, { $set: expect.objectContaining({ 'settings.instructions': 'Você é o Agente Atendente.', updatedBy: 'system' }) })
    expect(mocks.aiUpdateOne).toHaveBeenCalledWith({ feature: 'knowledge-reading' }, { $set: expect.objectContaining({ 'settings.instructions': 'do agente de atendimento' }) })
    expect(mocks.auditCreate).toHaveBeenCalledWith(expect.objectContaining({ userId: 'system', entidade: 'UsoIA', entidadeId: 'sales-agent', dadosAnteriores: { instructions: 'Você é o Agente Vendedor.' }, dadosNovos: { instructions: 'Você é o Agente Atendente.' } }))
  })
})

describe('renomeação do agente nos dados gravados (ZC-21)', () => {
  it('reescreve só a autoria dos envios do agente (sem userId) nas cotações', async () => {
    await renameQuoteSendAuthors()
    const [filter, pipeline, options] = mocks.quoteUpdateMany.mock.calls[0]
    expect(options).toEqual({ updatePipeline: true })
    expect(filter).toEqual({ envios: { $elemMatch: { userId: null, userNome: { $regex: '^Agente Vendedor \\(' } } } })
    const cond = pipeline[0].$set.envios.$map.in.$cond
    expect(cond[0].$and[0]).toEqual({ $eq: [{ $ifNull: ['$$envio.userId', null] }, null] })
    expect(cond[1].$mergeObjects[1].userNome.$replaceOne).toEqual({ input: '$$envio.userNome', find: 'Agente Vendedor (', replacement: 'Agente Atendente (' })
    expect(cond[2]).toBe('$$envio')
  })

  it('volta os rótulos salvos das rotinas da base de conhecimento aos do catálogo', async () => {
    await renameCronJobLabels()
    const reading = DEFAULT_CRON_JOBS.find((job) => job.id === 'agente-vendedor-leitura-documentos')!
    expect(reading.label).toBe('Continuar a leitura dos documentos da base de conhecimento do Agente Atendente')
    expect(mocks.integrationUpdateMany).toHaveBeenCalledWith(
      { integrationId: 'crons', 'publicValues.jobs': { $elemMatch: { id: reading.id, label: { $regex: 'Agente Vendedor' } } } },
      { $set: { 'publicValues.jobs.$[job].label': reading.label } },
      { arrayFilters: [{ 'job.id': reading.id, 'job.label': { $regex: 'Agente Vendedor' } }] },
    )
    expect(mocks.integrationUpdateMany).toHaveBeenCalledTimes(2)
  })

  it('renomeia o passo do agente no estado do Engramind e a origem das pendências do agente', async () => {
    await renameEngramindLocalData()
    expect(mocks.stateUpdateMany).toHaveBeenCalledWith({ 'bootstrap.steps': { $elemMatch: { id: 'agent', label: 'Agente Vendedor' } } }, { $set: { 'bootstrap.steps.$[step].label': 'Agente Atendente' } }, { arrayFilters: [{ 'step.id': 'agent', 'step.label': 'Agente Vendedor' }] })
    expect(mocks.pendingUpdateMany).toHaveBeenCalledWith({ 'body.origin.source': 'agente-vendedor', 'body.origin.label': 'Agente Vendedor' }, { $set: { 'body.origin.label': 'Agente Atendente' } })
  })

  it('a migração roda tudo sem tocar na auditoria antiga (coleção capped)', async () => {
    await agentRenameAtendenteMigration.run()
    expect(agentRenameAtendenteMigration.name).toBe('agent-rename-atendente')
    expect(mocks.quoteUpdateMany).toHaveBeenCalledTimes(1)
    expect(mocks.stateUpdateMany).toHaveBeenCalledTimes(1)
    expect(mocks.pendingUpdateMany).toHaveBeenCalledTimes(1)
    expect(mocks.auditCreate).not.toHaveBeenCalled()
  })
})
