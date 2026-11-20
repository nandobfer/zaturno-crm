import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

/**
 * Regras invioláveis: nenhuma tela importa o protótipo ou outras referências (`references/`), e as
 * telas de cotação e proposta (GO-DEV-705) usam só os componentes do repositório — os base
 * (`src/components/ui`, `wizard`, `feedback`, `motion`), o Design System Zaturno (`src/components/zaturno`,
 * adotado pela GO-DEV-867 / ADR 0005) e os componentes próprios do CRM montados sobre ele
 * (`src/components/crm`), estendidos por composição.
 */

const FORBIDDEN = /from\s+['"][./]*references\/[^'"]*['"]|import\(\s*['"][./]*references\//

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? walk(path) : /\.(tsx?)$/.test(name) ? [path] : []
  })
}

describe('telas feitas com os componentes do repositório (regras invioláveis)', () => {
  // Lê todo o src: sozinho leva menos de 1 s, mas com a suíte em paralelo passa dos 5 s padrão.
  it('nenhum arquivo de src importa o protótipo ou outras referências', { timeout: 30_000 }, () => {
    const offenders = walk(join(process.cwd(), 'src')).filter((file) => FORBIDDEN.test(readFileSync(file, 'utf8')))
    expect(offenders).toEqual([])
  })

  it('as telas de cotação e proposta usam os componentes do repositório', () => {
    const files = [...walk(join(process.cwd(), 'src/features/proposals/components')), ...walk(join(process.cwd(), 'src/features/funnel/components/quotes'))]
    expect(files.length).toBeGreaterThan(0)
    for (const file of files) {
      const source = readFileSync(file, 'utf8')
      const ui = [...source.matchAll(/from\s+['"]@\/components\/([^/'"]+)/g)].map((match) => match[1])
      for (const folder of ui) expect(['ui', 'zaturno', 'crm', 'wizard', 'feedback', 'motion']).toContain(folder)
    }
  })
})
