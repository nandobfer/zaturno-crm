import { describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ outcome: null as unknown }))

vi.mock('@/lib/auth/server', async (importOriginal) => ({ ...(await importOriginal<object>()), getAuthContext: async () => ({ canAny: () => true, can: () => true }) }))
vi.mock('@/features/mcp/server/tool-executor', async (importOriginal) => ({ ...(await importOriginal<object>()), executeTool: async () => mocks.outcome }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))

import { MCP_TOOLS } from '@/features/mcp/tools'
import { MCP_DOMAIN_LABELS } from '@/features/mcp/constants'
import { ASSISTANT_DOMAIN_LABELS } from '@/features/assistant/constants'
import { assistantToolMetas } from '@/features/assistant/server/tool-catalog'
import { groupLabelOf, toolConfirms } from '@/features/assistant/tool-tree'
import { toolInputSchema, toolJsonSchema } from '@/features/mcp/server/tool-executor'
import { attachmentOf, runAppTool } from '@/features/assistant/server/turn-tools'
import { groupAssistantParts } from '@/features/assistant/activity'
import { applyLiveLine, startLiveMessage } from '@/features/assistant/live-message'
import { toMessageDto } from '@/features/assistant/server/sessions'
import { mcpTextResult } from '@/features/mcp/protocol'
import type { IAssistantToolPart } from '@/lib/db/models/Assistant'

/** Ferramentas `relatorio_pdf_gerar` (ZC-30) e `relatorio_planilha_gerar` (ZC-89) e o cartão de arquivo no chat do assistente. */

const tool = MCP_TOOLS.find((item) => item.name === 'relatorio_pdf_gerar')!
const sheetTool = MCP_TOOLS.find((item) => item.name === 'relatorio_planilha_gerar')!
const identity = { userId: 'u1', authId: 'a1', sessionId: 's1', displayName: 'Assistente', companySlug: null, companyId: null }
const routeData = {
  relatorio: { tipo: 'time', titulo: 'Desempenho do time', periodo: '30 dias', resumo: '2 vendedores.', avisos: [] },
  arquivo: { id: 'r1', nome: 'desempenho-do-time-2026-11-23.pdf', tamanho: 48_213, paginas: 2, contentType: 'application/pdf', url: 'https://s3.exemplo/companies/x/reports/r1/a.pdf?X-Amz-Signature=abc' },
}

describe('metadados da ferramenta (fixos)', () => {
  it('nome, rota, método, grupo, risco, permissões e confirmação desligada por padrão', () => {
    expect(tool).toMatchObject({ kind: 'route', name: 'relatorio_pdf_gerar', method: 'POST', path: '/[slug]/reports/pdf', dominio: 'relatorios', risco: 'read', permissoes: [] })
    const meta = assistantToolMetas().find((item) => item.name === 'relatorio_pdf_gerar')
    expect(meta).toMatchObject({ group: 'relatorios', risk: 'read', permissions: [] })
    expect(toolConfirms(meta!, {})).toBe(false)
  })

  it('ZC-89: planilha — nome, rota, método, grupo, risco, permissões e confirmação desligada; no MCP e no assistente', () => {
    expect(sheetTool).toMatchObject({ kind: 'route', name: 'relatorio_planilha_gerar', method: 'POST', path: '/[slug]/reports/spreadsheet', dominio: 'relatorios', risco: 'read', permissoes: [] })
    const meta = assistantToolMetas().find((item) => item.name === 'relatorio_planilha_gerar')
    expect(meta).toMatchObject({ group: 'relatorios', risk: 'read', permissions: [] })
    expect(toolConfirms(meta!, {})).toBe(false)
    const schema = toolJsonSchema(toolInputSchema(sheetTool)) as { properties: Record<string, unknown> }
    expect(Object.keys(schema.properties)).toEqual(expect.arrayContaining(['relatorio', 'formato', 'colunas', 'secao', 'secoes', 'empresa']))
    expect(sheetTool.description).toContain('XLSX (padrão')
    expect(sheetTool.description).toContain('CSV')
  })

  it('o grupo tem rótulo legível nos dois mapas (árvore de ferramentas e passo do chat)', () => {
    expect(MCP_DOMAIN_LABELS.relatorios).toBe('Relatórios e planilhas')
    expect(groupLabelOf('relatorios')).toBe('Relatórios e planilhas')
    expect(ASSISTANT_DOMAIN_LABELS.relatorios).toEqual({ read: 'Montando o relatório', write: 'Montando o relatório' })
  })

  it('a entrada vira JSON Schema pela conversão única (sem instância do Zod)', () => {
    const schema = toolJsonSchema(toolInputSchema(tool)) as { type: string; properties: Record<string, unknown> }
    expect(schema.type).toBe('object')
    expect(Object.keys(schema.properties)).toEqual(expect.arrayContaining(['relatorio', 'secoes', 'empresa', 'periodo']))
    expect(JSON.stringify(schema)).not.toContain('"_zod"')
  })
})

describe('arquivo na conversa (sem link no texto)', () => {
  it('runAppTool devolve o cartão e tira a URL assinada do texto do modelo', async () => {
    mocks.outcome = { ok: true, status: 200, slug: 'acme', data: routeData, result: mcpTextResult(JSON.stringify(routeData)) }
    const result = await runAppTool(tool, { relatorio: 'time' }, identity)
    expect(result.ok).toBe(true)
    expect(result.arquivo).toEqual({ id: 'r1', nome: 'desempenho-do-time-2026-11-23.pdf', tamanho: 48_213, paginas: 2, empresa: 'acme' })
    expect(result.text).not.toContain('X-Amz-Signature')
    expect(result.text).not.toContain('https://')
    expect(result.text).toContain('Não escreva link')
    expect(result.text).toContain('2 vendedores.')
  })

  it('ZC-89: a planilha vira cartão sem páginas; o modelo recebe nome, formato, período e filtros, sem URL', async () => {
    const sheetData = {
      relatorio: { tipo: 'resultados', titulo: 'Resultados da empresa', periodo: 'Mês atual · 01/11/2026 a 23/11/2026', filtros: [{ rotulo: 'Filiais', valor: 'Centro' }], resumo: '3 etapas.', avisos: [], formato: 'xlsx', abas: [{ nome: 'Funil', linhas: 3, colunas: 2 }] },
      arquivo: { id: 'r9', nome: 'resultados-da-empresa-2026-11.xlsx', tamanho: 9_000, paginas: null, formato: 'xlsx', contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', url: 'https://s3.exemplo/companies/x/reports/r9/a.xlsx?X-Amz-Signature=abc' },
    }
    mocks.outcome = { ok: true, status: 200, slug: 'acme', data: sheetData, result: mcpTextResult(JSON.stringify(sheetData)) }
    const result = await runAppTool(sheetTool, { relatorio: 'resultados' }, identity)
    expect(result.arquivo).toEqual({ id: 'r9', nome: 'resultados-da-empresa-2026-11.xlsx', tamanho: 9_000, paginas: null, empresa: 'acme' })
    expect(result.text).not.toContain('https://')
    expect(result.text).not.toContain('companies/')
    expect(result.text).toContain('resultados-da-empresa-2026-11.xlsx')
    expect(result.text).toContain('"formato": "xlsx"')
    expect(result.text).toContain('01/11/2026 a 23/11/2026')
    expect(result.text).toContain('Centro')
  })

  it('resultado sem arquivo segue como antes', async () => {
    mocks.outcome = { ok: true, status: 200, slug: 'acme', data: { itens: [] }, result: mcpTextResult('{"itens":[]}') }
    const result = await runAppTool(tool, {}, identity)
    expect(result.arquivo).toBeUndefined()
    expect(attachmentOf({ arquivo: { id: 1 } }, null)).toBeNull()
  })

  it('o DTO da mensagem leva o cartão sem chave do storage nem URL', () => {
    const part: IAssistantToolPart = { type: 'tool', id: 't1', name: 'relatorio_pdf_gerar', group: 'relatorios', label: 'Montando o relatório', state: 'done', input: '{}', output: JSON.stringify(routeData), error: null, errorCode: null, confirmation: null, durationMs: 900, arquivo: { id: 'r1', nome: 'a.pdf', tamanho: 10, paginas: 1, empresa: 'acme' } }
    const dto = toMessageDto({ _id: 'm1', role: 'assistant', kind: 'message', text: '', clientMessageId: null, parts: [part], status: 'complete', errorCode: null, createdAt: new Date() } as never)
    expect(dto.parts[0]).toMatchObject({ type: 'step', arquivo: { id: 'r1', nome: 'a.pdf', empresa: 'acme' } })
    const json = JSON.stringify(dto)
    expect(json).not.toContain('X-Amz')
    expect(json).not.toContain('companies/')
    expect(json).not.toContain('relatorio_pdf_gerar')
  })

  it('a resposta ao vivo aplica o arquivo do step-end e o agrupamento cria o segmento file', () => {
    let live = startLiveMessage('m1', new Date().toISOString())
    live = applyLiveLine(live, { type: 'step-start', id: 't1', label: 'Montando o relatório' })!
    live = applyLiveLine(live, { type: 'step-end', id: 't1', state: 'done', errorCode: null, confirmation: null, arquivo: { id: 'r1', nome: 'a.pdf', tamanho: 10, paginas: 1, empresa: 'acme' } })!
    const segments = groupAssistantParts(live.parts)
    expect(segments.map((segment) => segment.kind)).toEqual(['activity', 'file'])
    expect(segments[1]).toMatchObject({ file: { id: 'r1', nome: 'a.pdf' } })
  })
})
