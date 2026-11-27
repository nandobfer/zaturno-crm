import { describe, expect, it } from 'vitest'
import { productListQuerySchema, productPriceInputSchema } from '@/features/products/schemas'
import { toolJsonSchema } from '@/features/mcp/tool-json-schema'

/** ZC-60: o assistente/MCP precisa ver no schema que `uf` aceita a sigla ou o coringa `*` (todas as UFs). */
describe('uf dos produtos no schema das ferramentas', () => {
  for (const [name, schema] of [
    ['productListQuerySchema', productListQuerySchema],
    ['productPriceInputSchema', productPriceInputSchema],
  ] as const) {
    it(`${name}: a descrição de uf cita a sigla e o coringa "*"`, () => {
      const json = toolJsonSchema(schema) as { properties: { uf: { description?: string } } }
      expect(json.properties.uf.description).toContain('Sigla da UF')
      expect(json.properties.uf.description).toContain('"*"')
    })
  }

  it('a regra não muda: sigla e "*" passam, UF inexistente falha', () => {
    expect(productListQuerySchema.safeParse({ uf: 'sp' }).data?.uf).toBe('SP')
    expect(productListQuerySchema.safeParse({ uf: '*' }).success).toBe(true)
    expect(productListQuerySchema.safeParse({ uf: 'XX' }).success).toBe(false)
  })
})
