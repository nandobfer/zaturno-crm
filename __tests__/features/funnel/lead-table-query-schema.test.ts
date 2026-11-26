import { describe, expect, it } from 'vitest'
import { leadExportSchema, leadTableQuerySchema } from '@/features/funnel/schemas'
import { parseTableSort, snapTablePageSize, SORTABLE_COLUMNS, TABLE_PAGE_SIZES } from '@/features/funnel/utils/lead-table'
import { MCP_TOOLS } from '@/features/mcp/tools'
import { toolInputSchema } from '@/features/mcp/server/tool-executor'
import { toolJsonSchema } from '@/features/mcp/tool-json-schema'

/**
 * Regressão da ZC-60: o assistente tentou 16 vezes a tabela de leads porque `porPagina` e `ordem` recusavam valores
 * sem mostrar a lista aceita. Agora o tamanho de página é ajustado ao mais próximo e os valores aparecem no schema.
 */

const pageSize = (value: unknown) => leadTableQuerySchema.parse(value === undefined ? {} : { porPagina: value }).porPagina

describe('itens por página da tabela de leads', () => {
  it('25, 50 e 100 passam sem mudar; ausente = 50', () => {
    for (const size of TABLE_PAGE_SIZES) expect(pageSize(size)).toBe(size)
    expect(pageSize('100')).toBe(100)
    expect(pageSize(undefined)).toBe(50)
  })

  it('valor fora da lista é ajustado ao tamanho válido mais próximo, sem erro', () => {
    expect(pageSize('30')).toBe(25)
    expect(pageSize(53)).toBe(50)
    expect(pageSize(200)).toBe(100)
    expect(pageSize(-1)).toBe(25)
    expect(pageSize(1)).toBe(25)
  })

  it('no empate fica o menor tamanho', () => {
    expect(snapTablePageSize(75)).toBe(50)
    expect(snapTablePageSize(37.5)).toBe(25)
  })
})

describe('ordenação da tabela de leads', () => {
  it('aceita coluna:asc|desc de cada coluna ordenável e de campo personalizado', () => {
    for (const coluna of SORTABLE_COLUMNS) {
      expect(leadTableQuerySchema.safeParse({ ordem: `${coluna}:asc` }).success, coluna).toBe(true)
      expect(leadTableQuerySchema.safeParse({ ordem: `${coluna}:desc` }).success, coluna).toBe(true)
    }
    expect(leadTableQuerySchema.safeParse({ ordem: 'campo:cnpj:desc' }).success).toBe(true)
  })

  it('coluna inexistente falha com o formato e as colunas na mensagem (tela e exportação)', () => {
    for (const schema of [leadTableQuerySchema, leadExportSchema]) {
      const parsed = schema.safeParse({ ordem: 'razaoSocial:asc', selecao: { tipo: 'ids', ids: ['a'.repeat(24)] }, colunas: ['cliente'] })
      const issue = parsed.error?.issues.find((item) => item.path[0] === 'ordem')
      expect(issue?.message).toContain('coluna:asc ou coluna:desc')
      expect(issue?.message).toContain('cliente')
    }
  })
})

describe('ferramenta funil_tabela_leads (assistente e MCP)', () => {
  const tool = MCP_TOOLS.find((item) => item.name === 'funil_tabela_leads')!
  const schema = toolJsonSchema(toolInputSchema(tool)) as { properties: Record<string, { enum?: number[]; default?: number; description?: string }> }

  it('expõe os tamanhos de página aceitos e o padrão', () => {
    expect(schema.properties.porPagina.enum).toEqual([25, 50, 100])
    expect(schema.properties.porPagina.description).toContain('padrão 50')
  })

  it('toda coluna citada na descrição de ordem é aceita por parseTableSort', () => {
    const description = schema.properties.ordem.description ?? ''
    expect(description).toContain('coluna:asc ou coluna:desc')
    const listed = description.match(/Colunas: ([^;]+);/)?.[1].split(', ') ?? []
    expect(listed.length).toBe(SORTABLE_COLUMNS.length)
    for (const coluna of listed) expect(parseTableSort(`${coluna}:desc`), coluna).not.toBeNull()
  })

  it('a descrição da ferramenta indica o total para contar', () => {
    expect(tool.description).toContain('total')
    expect(tool.description).toContain('25, 50, 100')
  })
})
