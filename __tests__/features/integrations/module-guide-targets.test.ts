import { readdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { GUIDE_TARGETS } from '@/features/guides/catalog/targets'
import { MODULE_INTEGRATION_IDS } from '@/lib/integrations/catalog'

/**
 * ZC-71: os cards das integrações que vêm de módulos da biblioteca marcam os destaques dos guias pelo
 * `slots.targetProps`. Todo alvo registrado no catálogo para uma dessas integrações precisa ser marcado pelo módulo
 * (senão o destaque some sem erro).
 */

const require = createRequire(import.meta.url)
const DIST = join(dirname(require.resolve('@nandobfer/integracoes')), 'integrations')
const moduleDir = (id: string) => id.replace('_', '-')
// Recursivo: os módulos podem dividir os componentes em subpastas (ex.: `auth/editor`, ZC-78).
const sourceOf = (id: string) =>
  readdirSync(join(DIST, moduleDir(id)), { recursive: true, encoding: 'utf8' })
    .filter((name) => name.endsWith('.js'))
    .map((name) => readFileSync(join(DIST, moduleDir(id), name), 'utf8'))
    .join('\n')

describe('destaques dos guias nos módulos da biblioteca', () => {
  const targets = GUIDE_TARGETS.filter((target) => MODULE_INTEGRATION_IDS.some((id) => target.id.startsWith(`${id}.`)))

  it('há alvos registrados para os módulos (Perfix, Autenticação, Exa.ai, Engramind)', () => {
    expect(targets.length).toBeGreaterThanOrEqual(7)
  })

  it('o cartão de filtros da lista (integrations.filters) é marcado pela central da biblioteca', () => {
    expect(GUIDE_TARGETS.find((target) => target.id === 'integrations.filters')?.rota).toBe('/administracao/integracoes')
    const source = readFileSync(join(dirname(require.resolve('@nandobfer/integracoes')), 'react', 'central', 'IntegrationListFilters.js'), 'utf8')
    expect(source).toContain('"integrations.filters"')
  })

  for (const target of targets) {
    it(`${target.id} é marcado pelo módulo`, () => {
      const id = MODULE_INTEGRATION_IDS.find((item) => target.id.startsWith(`${item}.`))!
      expect(sourceOf(id)).toContain(`"${target.id}"`)
    })
  }
})
