import { describe, expect, it } from 'vitest'
import { garimpeiroTools } from '@/features/mcp/tools/garimpeiro'
import { MCP_TOOLS } from '@/features/mcp/tools'
import { MCP_DOMAINS } from '@/features/mcp/constants'
import type { RouteToolDef } from '@/features/mcp/tools/define'

/** ZC-50: ferramentas do Agente Garimpeiro espelham as rotas reais da empresa, com o mesmo risco e a mesma permissão. */

const BASE = '/[slug]/settings/garimpeiro'
const EXPECTED: Array<[string, string, string, string]> = [
  ['garimpeiro_config_ler', 'read', 'garimpeiro.view', `GET ${BASE}`],
  ['garimpeiro_config_alterar', 'write', 'garimpeiro.configure', `PATCH ${BASE}`],
  ['garimpeiro_situacao_alterar', 'destructive', 'garimpeiro.configure', `POST ${BASE}/toggle`],
  ['garimpeiro_criterio_criar', 'write', 'garimpeiro.configure', `POST ${BASE}/criteria`],
  ['garimpeiro_criterio_alterar', 'write', 'garimpeiro.configure', `PATCH ${BASE}/criteria/[criterionId]`],
  ['garimpeiro_criterio_excluir', 'destructive', 'garimpeiro.configure', `DELETE ${BASE}/criteria/[criterionId]`],
  ['garimpeiro_criterios_ordenar', 'write', 'garimpeiro.configure', `PUT ${BASE}/criteria/order`],
  ['garimpeiro_motivos_listar', 'read', 'garimpeiro.view', `GET ${BASE}/reasons`],
  ['garimpeiro_motivo_criar', 'write', 'garimpeiro.configure', `POST ${BASE}/reasons`],
  ['garimpeiro_motivo_alterar', 'write', 'garimpeiro.configure', `PATCH ${BASE}/reasons/[reasonId]`],
  ['garimpeiro_desqualificados_listar', 'read', 'garimpeiro.view', `GET ${BASE}/disqualified`],
  ['garimpeiro_execucoes_listar', 'read', 'garimpeiro.view', `GET ${BASE}/runs`],
  ['garimpeiro_execucao_detalhar', 'read', 'garimpeiro.view', `GET ${BASE}/runs/[runId]`],
]

describe('ferramentas do Agente Garimpeiro', () => {
  it('metadados fixos: nome, risco, permissão e rota espelhada; todas registradas no domínio garimpeiro', () => {
    const tools = garimpeiroTools as RouteToolDef[]
    expect(MCP_DOMAINS).toContain('garimpeiro')
    expect(tools.map((tool) => [tool.name, tool.risco, tool.permissoes.join(','), `${tool.method} ${tool.path}`])).toEqual(EXPECTED)
    for (const tool of tools) {
      expect(MCP_TOOLS).toContain(tool)
      expect(tool.dominio).toBe('garimpeiro')
      expect(tool.path.startsWith('/ai/')).toBe(false)
    }
  })

  it('ZC-52: cadastrar motivo e editar o texto pelo MCP e pelo Agente Assistente (mesmo catálogo)', () => {
    const pick = (name: string) => {
      const tool = MCP_TOOLS.find((item) => item.name === name) as RouteToolDef
      return { kind: tool.kind, risco: tool.risco, permissoes: tool.permissoes, method: tool.method, path: tool.path }
    }
    expect(pick('garimpeiro_motivo_criar')).toEqual({ kind: 'route', risco: 'write', permissoes: ['garimpeiro.configure'], method: 'POST', path: `${BASE}/reasons` })
    expect(pick('garimpeiro_motivo_alterar')).toEqual({ kind: 'route', risco: 'write', permissoes: ['garimpeiro.configure'], method: 'PATCH', path: `${BASE}/reasons/[reasonId]` })

    const create = MCP_TOOLS.find((item) => item.name === 'garimpeiro_motivo_criar') as RouteToolDef
    expect(create.input.safeParse({ texto: 'Rede de franquias' }).success).toBe(true)
    expect(create.input.safeParse({ texto: 'ab' }).success).toBe(false)
    expect(create.input.safeParse({}).success).toBe(false)

    const alter = MCP_TOOLS.find((item) => item.name === 'garimpeiro_motivo_alterar') as RouteToolDef
    const reasonId = 'bbbbbbbbbbbbbbbbbbbbbbbb'
    expect(alter.input.safeParse({ reasonId, texto: 'Redes de franquias' }).success).toBe(true)
    expect(alter.input.safeParse({ reasonId, arquivado: true }).success).toBe(true)
    expect(alter.input.safeParse({ reasonId, texto: 'x' }).success).toBe(false)
  })

  it('desqualificar no funil é escrita com as permissões da ação; nenhuma ferramenta cria acesso', () => {
    const tool = MCP_TOOLS.find((item) => item.name === 'funil_desqualificar_lead') as RouteToolDef
    expect([tool.risco, tool.permissoes, `${tool.method} ${tool.path}`]).toEqual(['write', ['funnel.move', 'funnel.mark_lost'], 'POST /[slug]/leads/[id]/disqualify'])
    for (const item of garimpeiroTools) expect(item.name).not.toMatch(/token|convite|convidar|conceder|permiss|cargo|perfil|acesso/)
  })
})
