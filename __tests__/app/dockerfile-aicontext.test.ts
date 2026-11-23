import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

/** A imagem leva `aicontext/` para as ferramentas de documentação do MCP (ZC-19); caminhos relativos à raiz do repo. */
const root = path.resolve(__dirname, '../..')
const read = (file: string) => readFileSync(path.join(root, file), 'utf8')

describe('aicontext/ na imagem e no build', () => {
  it('o estágio runner do Dockerfile copia aicontext/ do builder', () => {
    const dockerfile = read('Dockerfile')
    const runner = dockerfile.slice(dockerfile.indexOf('AS runner'))
    expect(runner).toContain('COPY --from=builder --chown=nextjs:nodejs /app/aicontext ./aicontext')
  })

  it('o .dockerignore não exclui aicontext/', () => {
    const lines = read('.dockerignore').split('\n').map((line) => line.trim())
    expect(lines.some((line) => /^\/?aicontext\/?(\*\*)?$/.test(line))).toBe(false)
  })

  it('o next.config rastreia os .md de aicontext/ para a rota do MCP (standalone e Vercel)', () => {
    // A rota pode rastrear outros arquivos além dos `.md` (ex.: as imagens de marca dos relatórios em PDF, ZC-30);
    // o que o teste exige é que os `.md` estejam no rastreamento da rota do MCP.
    expect(read('next.config.ts')).toMatch(/outputFileTracingIncludes:\s*\{\s*"\/api\/mcp":\s*\["\.\/aicontext\/\*\*\/\*\.md"/)
  })
})
