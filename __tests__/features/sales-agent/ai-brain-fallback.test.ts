import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ generateAi: vi.fn() }))

vi.mock('@/lib/ai/generate', () => ({ generateAi: mocks.generateAi }))
vi.mock('@/features/sales-agent/engine/prompt', () => ({ buildInstructions: () => 'instruções', buildTurnPrompt: () => 'turno' }))

import { createAiBrain } from '@/features/sales-agent/engine/ai-brain'
import type { BrainRequest } from '@/features/sales-agent/engine/types'

type Tools = Record<string, { execute: (input: unknown, options: unknown) => Promise<unknown> }>
type Captured = { tools: Tools; fallbacks: unknown; canFallback: () => boolean; onFallback: () => void }

const fallbacks = [
  { provider: 'anthropic' as const, model: 'claude-sonnet', variant: null },
  { provider: 'vercel-gateway' as const, model: 'google/gemini-2.5-pro', variant: null },
]
const brain = () => createAiBrain({ provider: 'openai', model: 'gpt-5', fallbacks, timeoutSeconds: 30, companyId: 'c1' })

function request(): BrainRequest {
  return {
    context: { config: { assuntos: [] } },
    state: {},
    incoming: [],
    apresentados: [],
    commerce: null,
    catalog: { search: vi.fn(async () => ({ produtos: [], relaxado: false })) },
    memory: { create: vi.fn(async (texto: string) => ({ id: 'm1', texto })), update: vi.fn(async () => null), remove: vi.fn(async () => null) },
    onMemory: vi.fn(),
    onTool: vi.fn(),
    onQuote: vi.fn(),
  } as unknown as BrainRequest
}

beforeEach(() => vi.clearAllMocks())

describe('Agente Vendedor com provedor de reserva', () => {
  it('repassa a lista de fallbacks; sem ferramenta com efeito executada, o fallback pode refazer o turno', async () => {
    let captured: Captured | null = null
    mocks.generateAi.mockImplementation(async (req: Captured) => {
      captured = req
      await req.tools.buscar_produtos.execute({ termo: 'pneu', atributos: null, familia: null }, {})
      return { ok: false, error: 'falhou', failure: 'provider', usedFallback: false, durationMs: 1 }
    })
    await brain().decide(request())
    expect(captured!.fallbacks).toEqual(fallbacks)
    // Busca no catálogo é leitura: não impede a troca.
    expect(captured!.canFallback()).toBe(true)
  })

  it('depois de registrar memória do contato, o fallback não refaz o turno (evita memória duplicada)', async () => {
    let captured: Captured | null = null
    mocks.generateAi.mockImplementation(async (req: Captured) => {
      captured = req
      expect(req.canFallback()).toBe(true)
      await req.tools.registrar_memoria_contato.execute({ texto: 'prefere entrega na fazenda' }, {})
      return { ok: false, error: 'falhou', failure: 'provider', usedFallback: false, durationMs: 1 }
    })
    const result = await brain().decide(request())
    expect(result).toEqual({ ok: false, error: 'falhou' })
    expect(captured!.canFallback()).toBe(false)
  })

  it('a segunda tentativa recomeça o turno: a decisão da primeira não vale', async () => {
    mocks.generateAi.mockImplementation(async (req: Captured) => {
      await req.tools.responder.execute({ mensagens: ['oi'] }, {})
      req.onFallback()
      return { ok: true, text: '', usedFallback: true, durationMs: 1 }
    })
    expect(await brain().decide(request())).toEqual({ ok: false, error: 'O modelo não finalizou o turno' })
  })
})
