import { describe, expect, it } from 'vitest'
import { buildAuditLogFilter, toAuditOriginDto } from '@/features/audit/services/audit-log-service'
import { auditLogQuerySchema } from '@/features/audit/schemas'

/** Origem MCP na trilha (ZC-19): filtro `origem=mcp` e o selo com lista de campos permitidos (sem o id do token). */
describe('origem das ações na auditoria', () => {
  it('filtra só as ações feitas pelo MCP', () => {
    expect(buildAuditLogFilter(auditLogQuerySchema.parse({ origem: 'mcp' }))).toEqual({ 'origem.canal': 'mcp' })
    expect(buildAuditLogFilter(auditLogQuerySchema.parse({}))).toEqual({})
  })

  it('o DTO leva canal, prefixo e ferramenta, nunca o id do token nem campos desconhecidos', () => {
    const dto = toAuditOriginDto({ canal: 'mcp', tokenId: 'tok-secreto', tokenPrefixo: 'ztn_AbCd1234', ferramenta: 'tarefas_criar', extra: 'x' })
    expect(dto).toEqual({ canal: 'mcp', tokenPrefixo: 'ztn_AbCd1234', ferramenta: 'tarefas_criar' })
    expect(toAuditOriginDto(null)).toBeNull()
    expect(toAuditOriginDto({ canal: 'outro' })).toBeNull()
  })

  it('Agente Assistente (ZC-20): filtro origem=assistente e selo com a ferramenta, sem o id da sessão', () => {
    expect(buildAuditLogFilter(auditLogQuerySchema.parse({ origem: 'assistente' }))).toEqual({ 'origem.canal': 'assistente' })
    expect(toAuditOriginDto({ canal: 'assistente', sessaoId: 'sessao-1', ferramenta: 'clientes_editar' })).toEqual({ canal: 'assistente', ferramenta: 'clientes_editar' })
  })
})
