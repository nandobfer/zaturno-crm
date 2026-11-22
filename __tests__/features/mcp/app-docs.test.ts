import { mkdtempSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { APP_DOCS_UNAVAILABLE, listAppDocPaths, readAppDoc } from '@/features/mcp/server/app-docs'
import { docTools } from '@/features/mcp/tools/docs'
import type { CustomToolDef } from '@/features/mcp/tools/define'
import type { AuthContext } from '@/lib/auth/context'

/** Sem caminho absoluto do host: a pasta é resolvida pelo `process.cwd()` (raiz do repo em dev, `/app` na imagem). */
let dir: string

beforeEach(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), 'zaturno-docs-'))
  vi.spyOn(process, 'cwd').mockReturnValue(dir)
})

afterEach(() => {
  vi.restoreAllMocks()
  rmSync(dir, { recursive: true, force: true })
})

const tool = (name: string) => docTools.find((item) => item.name === name) as CustomToolDef
const run = (name: string, input: Record<string, unknown>) => tool(name).execute(tool(name).input.parse(input), { auth: {} as AuthContext })

describe('documentação do app (aicontext/) pelo MCP', () => {
  it('lista e lê os .md relativos ao diretório do processo', async () => {
    mkdirSync(path.join(dir, 'aicontext', 'modules'), { recursive: true })
    writeFileSync(path.join(dir, 'aicontext', 'README.md'), '# Índice\n\n## Módulos\n')
    writeFileSync(path.join(dir, 'aicontext', 'modules', 'mcp.md'), '# MCP\n\n## Token\nGere em Meu perfil.\n')
    expect(await listAppDocPaths()).toEqual(['README.md', 'modules/mcp.md'])
    expect((await readAppDoc('aicontext/modules/mcp.md')).content).toContain('Gere em Meu perfil')
    const listed = (await run('list_app_docs', {})) as { total: number; docs: Array<{ path: string; title: string; sections: string[] }> }
    expect(listed.docs.find((doc) => doc.path === 'modules/mcp.md')).toMatchObject({ title: 'MCP', sections: ['Token'] })
    const hits = (await run('search_app_docs', { query: 'meu perfil' })) as { hits: Array<{ path: string; section: string | null }> }
    expect(hits.hits[0]).toMatchObject({ path: 'modules/mcp.md', section: 'Token' })
  })

  it('pasta ausente: erro acionável, não "nenhum documento"', async () => {
    await expect(listAppDocPaths()).rejects.toThrow(APP_DOCS_UNAVAILABLE)
  })

  it('recusa subir de pasta, caminho absoluto e symlink para fora', async () => {
    mkdirSync(path.join(dir, 'aicontext'), { recursive: true })
    writeFileSync(path.join(dir, 'segredo.md'), 'fora')
    symlinkSync(path.join(dir, 'segredo.md'), path.join(dir, 'aicontext', 'atalho.md'))
    await expect(readAppDoc('../segredo.md')).rejects.toThrow('Caminho inválido')
    await expect(readAppDoc('/etc/passwd.md')).rejects.toThrow('Caminho inválido')
    await expect(readAppDoc('atalho.md')).rejects.toThrow('fora da documentação')
  })
})
