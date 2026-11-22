import { describe, expect, it, vi } from 'vitest'
import { handleMcpBody, handleMcpMessage, JSON_RPC_ERRORS, mcpTextResult, MCP_SERVER_INFO, type McpHandlers } from '@/features/mcp/protocol'

const handlers = (overrides: Partial<McpHandlers> = {}): McpHandlers => ({
  listTools: () => [{ name: 'clientes_listar', description: 'x', inputSchema: { type: 'object' } }],
  callTool: vi.fn(async () => mcpTextResult({ ok: true })),
  ...overrides,
})

describe('protocolo MCP (JSON-RPC sem estado)', () => {
  it('initialize devolve a versão pedida, a capacidade de ferramentas e o servidor zaturno', async () => {
    const res = await handleMcpMessage({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26' } }, handlers())
    expect(res?.result).toEqual({ protocolVersion: '2025-03-26', capabilities: { tools: { listChanged: false } }, serverInfo: MCP_SERVER_INFO })
    expect(MCP_SERVER_INFO.name).toBe('zaturno')
  })

  it('tools/list e tools/call repassam aos handlers', async () => {
    const h = handlers()
    expect((await handleMcpMessage({ jsonrpc: '2.0', id: 2, method: 'tools/list' }, h))?.result).toEqual({ tools: [expect.objectContaining({ name: 'clientes_listar' })] })
    await handleMcpMessage({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'clientes_listar', arguments: { busca: 'a' } } }, h)
    expect(h.callTool).toHaveBeenCalledWith('clientes_listar', { busca: 'a' }, {})
  })

  it('notificação não tem resposta; lote só de notificações devolve null (HTTP 202)', async () => {
    expect(await handleMcpMessage({ jsonrpc: '2.0', method: 'notifications/initialized' }, handlers())).toBeNull()
    expect(await handleMcpBody([{ jsonrpc: '2.0', method: 'notifications/initialized' }], handlers())).toBeNull()
  })

  it('erros: requisição inválida, método desconhecido e tools/call sem nome', async () => {
    expect((await handleMcpMessage({ id: 1 }, handlers()))?.error?.code).toBe(JSON_RPC_ERRORS.invalidRequest)
    expect((await handleMcpMessage({ jsonrpc: '2.0', id: 1, method: 'resources/list' }, handlers()))?.error?.code).toBe(JSON_RPC_ERRORS.methodNotFound)
    expect((await handleMcpMessage({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: {} }, handlers()))?.error?.code).toBe(JSON_RPC_ERRORS.invalidParams)
  })

  it('lote responde cada mensagem com id, na ordem', async () => {
    const res = await handleMcpBody([{ jsonrpc: '2.0', id: 'a', method: 'ping' }, { jsonrpc: '2.0', method: 'notifications/x' }, { jsonrpc: '2.0', id: 'b', method: 'ping' }], handlers())
    expect((res as Array<{ id: string }>).map((item) => item.id)).toEqual(['a', 'b'])
  })
})
