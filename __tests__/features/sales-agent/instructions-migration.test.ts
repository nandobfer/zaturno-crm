import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ updateMany: vi.fn() }))
vi.mock('@/lib/db/models/AiFeatureSettings', () => ({ AiFeatureSettings: { updateMany: mocks.updateMany } }))

import { SALES_AGENT_INSTRUCTIONS_V1, salesAgentInstructionsV2Migration } from '@/lib/db/migrations/sales-agent-instructions-v2'
import { SALES_AGENT_INSTRUCTIONS_V2, salesAgentInstructionsV3Migration } from '@/lib/db/migrations/sales-agent-instructions-v3'
import { DEFAULT_SALES_AGENT_INSTRUCTIONS } from '@/features/ai/constants'

beforeEach(() => vi.clearAllMocks())

describe('instruções-base do Agente Vendedor (v2)', () => {
  it('troca só as instruções padrão da v1 (que mandavam se apresentar) pelas novas', async () => {
    await salesAgentInstructionsV2Migration.run()
    expect(mocks.updateMany).toHaveBeenCalledWith({ feature: 'sales-agent', 'settings.instructions': SALES_AGENT_INSTRUCTIONS_V1 }, { $set: { 'settings.instructions': DEFAULT_SALES_AGENT_INSTRUCTIONS } })
    expect(SALES_AGENT_INSTRUCTIONS_V1).toContain('Apresente-se na primeira resposta')
    expect(DEFAULT_SALES_AGENT_INSTRUCTIONS).toContain('nunca cumprimente nem se apresente')
  })
})

describe('instruções-base do Agente Vendedor (v3)', () => {
  it('troca só as instruções padrão da v2 (passavam todo pedido de preço) pelas que seguem os gatilhos ligados', async () => {
    await salesAgentInstructionsV3Migration.run()
    expect(mocks.updateMany).toHaveBeenCalledWith({ feature: 'sales-agent', 'settings.instructions': SALES_AGENT_INSTRUCTIONS_V2 }, { $set: { 'settings.instructions': DEFAULT_SALES_AGENT_INSTRUCTIONS } })
    expect(SALES_AGENT_INSTRUCTIONS_V2).toContain('quando um gatilho acontecer (pedido de cotação, preço, compra')
    expect(DEFAULT_SALES_AGENT_INSTRUCTIONS).toContain('só pelos gatilhos ligados')
    expect(DEFAULT_SALES_AGENT_INSTRUCTIONS).not.toBe(SALES_AGENT_INSTRUCTIONS_V2)
    expect(DEFAULT_SALES_AGENT_INSTRUCTIONS.startsWith('Você é o Agente Atendente de uma empresa')).toBe(true)
  })
})
