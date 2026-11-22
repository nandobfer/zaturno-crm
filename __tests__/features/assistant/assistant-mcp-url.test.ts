import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))

import { isPrivateAddress, mcpServerAllowedFor, mcpToolConfirms, mcpToolName, mcpToolRisk, mcpUrlProblem } from '@/features/assistant/mcp'
import { mcpHostProblem } from '@/features/assistant/server/mcp'

const INTERNAL = 'Endereços internos não são permitidos'

describe('URL de MCP externo (SSRF)', () => {
  it('aceita https público', () => {
    expect(mcpUrlProblem('https://mcp.exemplo.com/mcp')).toBeNull()
    expect(mcpUrlProblem('https://[2606:4700::1111]/mcp')).toBeNull()
  })

  it.each([
    'https://localhost/',
    'https://foo.localhost/',
    'https://127.0.0.1/',
    'https://2130706433/', // 127.0.0.1 em decimal (o URL normaliza)
    'https://0.0.0.0/',
    'https://10.1.2.3/',
    'https://100.64.0.1/', // CGNAT
    'https://172.20.0.1/',
    'https://192.168.0.10/',
    'https://192.0.0.1/',
    'https://169.254.169.254/latest/meta-data/',
    'https://[::]/',
    'https://[::0]/',
    'https://[::1]/',
    'https://[::ffff:169.254.169.254]/latest/meta-data/',
    'https://[::ffff:127.0.0.1]/',
    'https://[::ffff:a9fe:a9fe]/',
    'https://[64:ff9b::a9fe:a9fe]/',
    'https://[2002:a9fe:a9fe::1]/',
    'https://[fd00::1]/',
    'https://[fe80::1]/',
    'https://metadata.google.internal/',
    'https://impressora.local/',
  ])('recusa endereço interno: %s', (url) => {
    expect(mcpUrlProblem(url)).toBe(INTERNAL)
  })

  it('exige https e não aceita credencial na URL', () => {
    expect(mcpUrlProblem('http://mcp.exemplo.com/')).toBe('Use um endereço https')
    expect(mcpUrlProblem('https://user:senha@mcp.exemplo.com/')).toMatch(/usuário e senha/)
    expect(mcpUrlProblem('não é url')).toBe('Informe uma URL válida')
  })

  it('http://localhost só em desenvolvimento', () => {
    expect(mcpUrlProblem('http://localhost:3333/mcp', { allowLocal: true })).toBeNull()
    expect(mcpUrlProblem('http://localhost:3333/mcp')).toBe('Use um endereço https')
  })

  it('isPrivateAddress cobre os IPs que o DNS devolve', () => {
    for (const ip of ['127.0.0.1', '10.0.0.1', '::1', '::ffff:10.0.0.1', '::', 'fc00::1']) expect(isPrivateAddress(ip)).toBe(true)
    for (const ip of ['8.8.8.8', '2001:4860:4860::8888', '::ffff:8.8.8.8']) expect(isPrivateAddress(ip)).toBe(false)
  })

  it('servidor: nome público que resolve para IP interno é recusado (qualquer endereço da resposta)', async () => {
    expect(await mcpHostProblem('https://mcp.exemplo.com/', async () => [{ address: '93.184.216.34' }])).toBeNull()
    expect(await mcpHostProblem('https://rebind.exemplo.com/', async () => [{ address: '93.184.216.34' }, { address: '169.254.169.254' }])).toBe(INTERNAL)
    expect(await mcpHostProblem('https://v6.exemplo.com/', async () => [{ address: '::ffff:127.0.0.1' }])).toBe(INTERNAL)
    expect(await mcpHostProblem('https://nao-existe.exemplo.com/', async () => Promise.reject(new Error('ENOTFOUND')))).toBe('Não encontrei esse endereço')
    expect(await mcpHostProblem('https://[::ffff:a9fe:a9fe]/', async () => [{ address: '8.8.8.8' }])).toBe(INTERNAL)
  })
})

describe('ferramentas de MCP externo', () => {
  it('nome no modelo, risco pela anotação e confirmação', () => {
    expect(mcpToolName('crm_x', 'buscar.cliente')).toBe('mcp_crm_x_buscar_cliente')
    expect(mcpToolName('s', 'x'.repeat(100)).length).toBeLessThanOrEqual(64)
    expect(mcpToolRisk({ readOnlyHint: true })).toBe('read')
    expect(mcpToolRisk({ destructiveHint: false })).toBe('write')
    expect(mcpToolRisk(null)).toBe('destructive')
    expect(mcpToolConfirms({ name: 'ler', annotations: { readOnlyHint: true } }, {})).toBe(false)
    expect(mcpToolConfirms({ name: 'apagar', annotations: null }, {})).toBe(true)
  })

  it('liberação por perfil: lista vazia = ninguém; desligado = ninguém', () => {
    expect(mcpServerAllowedFor({ enabled: true, roleIds: [] }, ['r1'])).toBe(false)
    expect(mcpServerAllowedFor({ enabled: false, roleIds: ['r1'] }, ['r1'])).toBe(false)
    expect(mcpServerAllowedFor({ enabled: true, roleIds: ['r1'] }, ['r2', 'r1'])).toBe(true)
  })
})
