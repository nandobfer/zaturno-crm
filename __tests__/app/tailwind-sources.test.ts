import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * Regressão da ZC-71: sem o `@source` da biblioteca, o Tailwind não gera as classes usadas só nos componentes dela
 * (ex.: o cursor do campo privado e partes da central de integrações) e a tela da prévia perde o estilo.
 */
describe('fontes do Tailwind (globals.css)', () => {
  const css = readFileSync(join(process.cwd(), 'src/app/globals.css'), 'utf8')

  it.each(['@nandobfer/integracoes/dist', '@engramind/client/dist'])('inclui os componentes de %s', (pkg) => {
    expect(css).toContain(`@source "../../node_modules/${pkg}";`)
  })
})
