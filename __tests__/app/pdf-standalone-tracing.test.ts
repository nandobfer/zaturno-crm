import { existsSync, globSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import nextConfig, { PDF_ROUTES } from '../../next.config'

/**
 * Regressão da ZC-60: com `next build --webpack`, o rastreamento não segue o `createRequire` do pdfkit e as fontes
 * padrão (`standard-fonts/*.cjs` + `chunks/`) ficavam fora do standalone — nenhum PDF era gerado em produção.
 */
const root = path.resolve(__dirname, '../..')
const read = (file: string) => readFileSync(path.join(root, file), 'utf8')
const PDFKIT_GLOB = './node_modules/.pnpm/pdfkit@*/node_modules/pdfkit/js/**'

describe('pdfkit no standalone', () => {
  const includes = nextConfig.outputFileTracingIncludes ?? {}

  it('toda rota que gera PDF rastreia os arquivos do pdfkit', () => {
    for (const route of [
      '/api/[slug]/reports/pdf',
      '/api/[slug]/reports/[id]/pdf',
      '/api/[slug]/leads/[id]/proposals',
      '/api/[slug]/leads/[id]/quotes/[quoteId]/send',
      '/api/mcp',
      '/api/assistant/sessions/[id]/messages',
      '/api/assistant/actions/[id]',
      '/api/webhooks/meta',
    ]) expect(PDF_ROUTES, route).toContain(route)
    for (const route of PDF_ROUTES) expect(includes[route], route).toContain(PDFKIT_GLOB)
  })

  it('as rotas de PDF continuam com o que já rastreavam (documentação e marca)', () => {
    expect(includes['/api/mcp']).toEqual(expect.arrayContaining(['./aicontext/**/*.md', './public/brand/*']))
    expect(includes['/api/[slug]/reports/pdf']).toEqual(expect.arrayContaining(['./public/brand/*']))
  })

  it('cada rota de PDF existe no app', () => {
    for (const route of PDF_ROUTES) expect(existsSync(path.join(root, `src/app${route}/route.ts`)), route).toBe(true)
  })

  it('o glob alcança as fontes padrão carregadas por createRequire', () => {
    const files = globSync(PDFKIT_GLOB.slice(2), { cwd: root })
    expect(files.some((file) => file.endsWith('js/standard-fonts/Helvetica.cjs'))).toBe(true)
    expect(files.some((file) => file.endsWith('js/standard-fonts/HelveticaBold.cjs'))).toBe(true)
    expect(files.some((file) => /js\/standard-fonts\/chunks\/.+\.cjs$/.test(file))).toBe(true)
  })

  it('o runner do Dockerfile gera um PDF de verificação depois de copiar o standalone', () => {
    const dockerfile = read('Dockerfile')
    const runner = dockerfile.slice(dockerfile.indexOf('AS runner'))
    const standalone = runner.indexOf('/app/.next/standalone ./')
    const check = runner.indexOf('RUN node scripts/check-pdf-render.mjs')
    expect(runner).toContain('COPY --from=builder /app/scripts/check-pdf-render.mjs ./scripts/check-pdf-render.mjs')
    expect(standalone).toBeGreaterThan(-1)
    expect(check).toBeGreaterThan(standalone)
    expect(check).toBeLessThan(runner.indexOf('USER nextjs'))
  })
})
