import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  getAuthContext: vi.fn(),
  getAiFeature: vi.fn(async (feature: string) => ({ feature, settings: {}, isDefault: true, availability: { available: false, reason: null }, updatedAt: null })),
  saveAiFeature: vi.fn(async (feature: string, settings: unknown) => ({ feature, settings, isDefault: false, availability: { available: true, reason: null }, updatedAt: null })),
}))

vi.mock('@/lib/auth/server', () => ({ getAuthContext: mocks.getAuthContext }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/features/ai/server/settings', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/ai/server/settings')>()),
  getAiFeature: mocks.getAiFeature,
  saveAiFeature: mocks.saveAiFeature,
}))

import { GET, PUT } from '@/app/api/ai/features/[feature]/route'
import { AI_FEATURE_IDS } from '@/features/ai/constants'
import {
  DEFAULT_ASSISTANT_FEATURE,
  DEFAULT_CLASSIFICADOR_AFFINITIES_FEATURE,
  DEFAULT_CLASSIFICADOR_EXPLANATION_FEATURE,
  DEFAULT_CLASSIFICADOR_FEATURE,
  DEFAULT_CLASSIFICADOR_WEIGHTS_FEATURE,
  DEFAULT_GARIMPEIRO_FEATURE,
  DEFAULT_KNOWLEDGE_READING_FEATURE,
  DEFAULT_SALES_AGENT_FEATURE,
  DEFAULT_SUMMARY_FEATURE,
  DEFAULT_TRANSCRIPTION_FEATURE,
} from '@/features/ai/schemas'
import { buildAuthContext } from '@/lib/auth/context'
import { DEFAULT_ASSISTANT_AVATAR } from '@/features/assistant/avatar'
import { makeUser } from '../../helpers/auth'

const DEFAULTS: Record<(typeof AI_FEATURE_IDS)[number], unknown> = {
  'sales-agent': DEFAULT_SALES_AGENT_FEATURE,
  summary: DEFAULT_SUMMARY_FEATURE,
  transcription: DEFAULT_TRANSCRIPTION_FEATURE,
  'knowledge-reading': DEFAULT_KNOWLEDGE_READING_FEATURE,
  classificador: DEFAULT_CLASSIFICADOR_FEATURE,
  'classificador-explanation': DEFAULT_CLASSIFICADOR_EXPLANATION_FEATURE,
  'classificador-weights': DEFAULT_CLASSIFICADOR_WEIGHTS_FEATURE,
  'classificador-affinities': DEFAULT_CLASSIFICADOR_AFFINITIES_FEATURE,
  assistant: DEFAULT_ASSISTANT_FEATURE,
  garimpeiro: DEFAULT_GARIMPEIRO_FEATURE,
}

const url = (feature: string) => `http://x/api/ai/features/${feature}`
const put = (feature: string, body: unknown) => PUT(new NextRequest(url(feature), { method: 'PUT', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } }), { params: Promise.resolve({ feature }) })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.getAuthContext.mockResolvedValue(buildAuthContext(makeUser(['admin'])))
})

describe('API de usos de IA', () => {
  it('liga o interruptor global do Agente Classificador (regressão: respondia 404 "Uso de IA não encontrado")', async () => {
    const res = await put('classificador', { enabled: true })
    expect(res.status).toBe(200)
    expect(mocks.saveAiFeature).toHaveBeenCalledWith('classificador', { enabled: true }, expect.anything())
  })

  it('corpo inválido responde 400 e não grava', async () => {
    const res = await put('classificador', { enabled: 'sim' })
    expect(res.status).toBe(400)
    expect(mocks.saveAiFeature).not.toHaveBeenCalled()
  })

  it('uso inexistente responde 404 no GET e no PUT', async () => {
    const getRes = await GET(new NextRequest(url('nao-existe')), { params: Promise.resolve({ feature: 'nao-existe' }) })
    expect(getRes.status).toBe(404)
    const putRes = await put('nao-existe', { enabled: true })
    expect(putRes.status).toBe(404)
    expect(JSON.stringify(await putRes.json())).toContain('Uso de IA não encontrado')
    expect(mocks.saveAiFeature).not.toHaveBeenCalled()
  })

  it.each([...AI_FEATURE_IDS])('todo uso é gravável pela rota: %s', async (feature) => {
    const res = await put(feature, DEFAULTS[feature])
    expect(res.status).toBe(200)
    expect(mocks.saveAiFeature).toHaveBeenCalledWith(feature, expect.anything(), expect.anything())
  })

  it('sem integrations.ai.edit, não grava (403)', async () => {
    mocks.getAuthContext.mockResolvedValue(buildAuthContext(makeUser([])))
    const res = await put('classificador', { enabled: true })
    expect(res.status).toBe(403)
    expect(mocks.saveAiFeature).not.toHaveBeenCalled()
  })

  it('avatar do assistente com campo desconhecido ou fora da faixa responde 400 e não grava', async () => {
    const unknown = await put('assistant', { ...DEFAULT_ASSISTANT_FEATURE, avatar: { ...DEFAULT_ASSISTANT_AVATAR, extra: 1 } })
    expect(unknown.status).toBe(400)
    const range = await put('assistant', { ...DEFAULT_ASSISTANT_FEATURE, avatar: { ...DEFAULT_ASSISTANT_AVATAR, size: 999 } })
    expect(range.status).toBe(400)
    expect(mocks.saveAiFeature).not.toHaveBeenCalled()
  })
})
