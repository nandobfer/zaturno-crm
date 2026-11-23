import { describe, expect, it } from 'vitest'
import { asSchema, jsonSchema } from 'ai'
import { z } from 'zod'
import { MCP_TOOLS } from '@/features/mcp/tools'
import { toolDescriptor } from '@/features/mcp/server/handler'
import { companyInputShape, toolInputSchema } from '@/features/mcp/server/tool-executor'
import { toolJsonSchema } from '@/features/mcp/tool-json-schema'

/**
 * Regressão do turno do assistente (ZC-20): o catálogo inteiro precisa virar JSON Schema pela MESMA regra do
 * servidor MCP. Antes, o Zod cru ia ao `streamText`, e um único `z.coerce.date()` lançava "Date cannot be
 * represented in JSON Schema", derrubando todo turno (principal e reserva) como falha do provedor.
 */

/** O `modelInput` que o turno monta para as ferramentas do Zaturno (`appToolsFor`, sem `confirmar`). */
const turnInput = (tool: (typeof MCP_TOOLS)[number]) => z.object({ ...tool.input.shape, ...companyInputShape(tool) })

const DATE_TOOLS = ['funil_listar_leads', 'funil_tabela_leads', 'campanhas_criar', 'campanhas_editar', 'campanhas_previa_agenda']

const hasDateTime = (value: unknown): boolean =>
  Boolean(value) && typeof value === 'object' && ((value as Record<string, unknown>).format === 'date-time' || Object.values(value as Record<string, unknown>).some(hasDateTime))

describe('conversão do schema de entrada das ferramentas', () => {
  it('todas as ferramentas do Zaturno convertem sem lançar e a AI SDK aceita o resultado', () => {
    for (const tool of MCP_TOOLS) {
      const schema = toolJsonSchema(turnInput(tool))
      expect(schema, tool.name).toMatchObject({ type: 'object' })
      expect(schema.$schema, tool.name).toBeUndefined()
      expect(schema instanceof z.ZodType, tool.name).toBe(false)
      // O mesmo caminho do `streamText`: `asSchema` sobre o `inputSchema` entregue ao `dynamicTool`.
      expect(() => asSchema(jsonSchema(schema)).jsonSchema, tool.name).not.toThrow()
    }
  })

  it('o Zod cru (o bug) não converte nas ferramentas com data — prova de que o teste acima pegaria a regressão', () => {
    const tool = MCP_TOOLS.find((item) => item.name === 'campanhas_previa_agenda')!
    expect(() => asSchema(turnInput(tool)).jsonSchema).toThrow(/Date cannot be represented/)
  })

  it('campos de data viram string date-time (com o formato descrito) nas ferramentas que têm data', () => {
    const withDates = MCP_TOOLS.filter((tool) => hasDateTime(toolJsonSchema(turnInput(tool)))).map((tool) => tool.name)
    expect(withDates).toEqual(expect.arrayContaining(DATE_TOOLS))
    const preview = toolJsonSchema(turnInput(MCP_TOOLS.find((item) => item.name === 'campanhas_previa_agenda')!)) as { properties: Record<string, unknown> }
    expect(preview.properties.inicio).toMatchObject({ type: 'string', format: 'date-time', description: expect.stringContaining('ISO 8601') })
  })

  it('descrição própria do campo de data é preservada', () => {
    const schema = toolJsonSchema(z.object({ de: z.coerce.date().describe('Início do período') })) as { properties: { de: Record<string, unknown> } }
    expect(schema.properties.de).toMatchObject({ type: 'string', format: 'date-time', description: 'Início do período' })
  })

  it('a validação continua no Zod: a string ISO enviada pelo modelo vira Date', () => {
    const tool = MCP_TOOLS.find((item) => item.name === 'campanhas_previa_agenda')!
    const sample = { inicio: '2026-11-24T09:00:00-03:00' }
    const parsed = toolInputSchema(tool).partial().safeParse(sample)
    expect(parsed.success).toBe(true)
    expect((parsed.data as { inicio?: unknown }).inicio).toBeInstanceOf(Date)
  })

  it('MCP e assistente não divergem: o descritor do MCP usa a mesma regra', () => {
    for (const tool of MCP_TOOLS) expect(toolDescriptor(tool).inputSchema, tool.name).toEqual(toolJsonSchema(toolInputSchema(tool)))
  })
})
