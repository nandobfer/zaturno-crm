import { spawnSync } from 'node:child_process'
import { copyFileSync, cpSync, existsSync, globSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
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

  it('o CI builda o estágio runner do Dockerfile e repete a verificação em todo pull request', () => {
    const ci = read('.github/workflows/ci.yml')
    expect(ci).toMatch(/on:\n(?:.*\n)*?\s+pull_request:/)
    const job = ci.slice(ci.indexOf('\n  imagem:'))
    expect(job).toContain('docker/build-push-action@')
    expect(job).toContain('target: runner')
    expect(job).toContain('scripts/check-pdf-render.mjs')
    expect(job).not.toContain('continue-on-error')
    expect(job).toContain("grep -q '\\[build\\] PDF de verificação gerado pelo @react-pdf/renderer'")
    // Prova negativa: confere a remoção, o código 1 e a mensagem das fontes ausentes, não só o código de saída.
    expect(job).toContain("grep -q '^removido: '")
    expect(job).toContain("grep -qx 'status=1'")
    expect(job).toContain("grep -q 'js/standard-fonts/Helvetica.cjs'")
  })
})

/**
 * Verificação da imagem (`scripts/check-pdf-render.mjs`): no standalone do Webpack só existe o que foi rastreado e o
 * React vai embutido nos chunks, então o script não pode resolver nada por nome a partir de `scripts/` (deploy de
 * 27/11: `Cannot find package 'react'`). Ele usa o pdfkit vizinho do `@react-pdf/renderer` no `.pnpm`.
 */
describe('scripts/check-pdf-render.mjs', () => {
  const SCRIPT = path.join(root, 'scripts/check-pdf-render.mjs')
  const rendererStore = path.join(root, globSync('node_modules/.pnpm/@react-pdf+renderer@*', { cwd: root })[0])
  const realPdfkit = realpathSync(path.join(rendererStore, 'node_modules/pdfkit'))
  const realRenderer = realpathSync(path.join(rendererStore, 'node_modules/@react-pdf/renderer'))
  const temps: string[] = []
  afterEach(() => {
    for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true })
  })

  /**
   * Raiz falsa de standalone: `.pnpm/@react-pdf+renderer@x/node_modules/{pdfkit,@react-pdf/renderer}` como links para
   * `pdfkit` e para o renderer real (`renderer: false` simula o renderer fora do standalone).
   */
  const fakeRoot = (pdfkit: string | null, { renderer = true } = {}) => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'zc60-pdf-'))
    temps.push(dir)
    const rendererModules = path.join(dir, 'node_modules/.pnpm/@react-pdf+renderer@4.9.0_react@19.2.3/node_modules')
    mkdirSync(path.join(rendererModules, '@react-pdf'), { recursive: true })
    if (pdfkit) symlinkSync(pdfkit, path.join(rendererModules, 'pdfkit'), 'dir')
    if (renderer) symlinkSync(realRenderer, path.join(rendererModules, '@react-pdf/renderer'), 'dir')
    return dir
  }

  /** Cópia do pacote real com só as partes pedidas, como um standalone que perdeu arquivos. */
  const partialPdfkit = (dir: string, { fonts, chunks }: { fonts: boolean; chunks: boolean }) => {
    const target = path.join(dir, 'node_modules/.pnpm/pdfkit@0.20.1/node_modules/pdfkit')
    mkdirSync(path.join(target, 'js'), { recursive: true })
    for (const file of ['package.json', 'js/pdfkit.node.mjs', 'js/pdfkit.js']) copyFileSync(path.join(realPdfkit, file), path.join(target, file))
    if (fonts) {
      cpSync(path.join(realPdfkit, 'js/standard-fonts'), path.join(target, 'js/standard-fonts'), {
        recursive: true,
        filter: (source) => chunks || !source.includes(`${path.sep}chunks`),
      })
    }
    return target
  }

  const run = (dir: string) => spawnSync(process.execPath, [SCRIPT, dir], { encoding: 'utf8', timeout: 15_000 })
  const loadScript = async () =>
    (await import(pathToFileURL(SCRIPT).href)) as { missingPdfkitFiles: (dir: string) => string[] }

  it('não resolve pacotes por nome a partir de scripts/', () => {
    const source = read('scripts/check-pdf-render.mjs')
    expect(source).not.toMatch(/from ["'](?!node:)/)
    expect(source).not.toMatch(/import\(\s*["'](?!node:)/)
  })

  it('gera o PDF pelo pdfkit vizinho do renderer e pelo próprio @react-pdf/renderer', () => {
    const result = run(fakeRoot(realPdfkit))
    expect(result.status, result.stderr).toBe(0)
    expect(result.stdout).toContain('[build] PDF de verificação gerado (')
    expect(result.stdout).toMatch(/\[build\] PDF de verificação gerado pelo @react-pdf\/renderer \d+\.\d+\.\d+ \(\d+ bytes\)/)
  })

  it('falha quando o pacote do renderer ficou fora do standalone', () => {
    const result = run(fakeRoot(realPdfkit, { renderer: false }))
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('pacote @react-pdf/renderer ausente')
    expect(result.stdout).not.toContain('pelo @react-pdf/renderer')
  })

  it('falha quando as fontes padrão ficaram fora do standalone', async () => {
    const dir = fakeRoot(null)
    const pdfkit = partialPdfkit(dir, { fonts: false, chunks: false })
    symlinkSync(pdfkit, path.join(dir, 'node_modules/.pnpm/@react-pdf+renderer@4.9.0_react@19.2.3/node_modules/pdfkit'), 'dir')
    const result = run(dir)
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('js/standard-fonts/Helvetica.cjs')
    expect(result.stderr).toContain('chunks')
    expect(result.stderr).toContain('outputFileTracingIncludes')

    const { missingPdfkitFiles } = await loadScript()
    expect(missingPdfkitFiles(pdfkit).filter((file) => /^js\/standard-fonts\/\w+\.cjs$/.test(file))).toHaveLength(14)
  })

  it('falha quando só os chunks das fontes ficaram de fora', () => {
    const dir = fakeRoot(null)
    const pdfkit = partialPdfkit(dir, { fonts: true, chunks: false })
    symlinkSync(pdfkit, path.join(dir, 'node_modules/.pnpm/@react-pdf+renderer@4.9.0_react@19.2.3/node_modules/pdfkit'), 'dir')
    const result = run(dir)
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('js/standard-fonts/chunks/*.cjs')
    expect(result.stderr).not.toContain('Helvetica.cjs')
  })

  it('falha sem o renderer ou sem o pdfkit ao lado dele', () => {
    const empty = mkdtempSync(path.join(os.tmpdir(), 'zc60-pdf-'))
    temps.push(empty)
    const noRenderer = run(empty)
    expect(noRenderer.status).toBe(1)
    expect(noRenderer.stderr).toContain('@react-pdf/renderer não encontrado')

    const noPdfkit = run(fakeRoot(null))
    expect(noPdfkit.status).toBe(1)
    expect(noPdfkit.stderr).toContain('pdfkit não encontrado ao lado do renderer')
  })
})
