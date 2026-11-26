import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * Por padrão o navegador não deixa um `<fieldset>` ficar mais estreito que o próprio conteúdo (`min-inline-size:
 * min-content`): sem `min-w-0`, os editores da Landing e dos Guias cortavam a página na lateral do celular (ZC-57). O
 * happy-dom não calcula layout, então o contrato é conferido no código de cada editor.
 */
const FILES = [
  'src/features/integrations/components/landing/LandingHighlightsField.tsx',
  'src/features/integrations/components/landing/LandingFeaturesField.tsx',
  'src/features/integrations/components/landing/LandingStepsField.tsx',
  'src/features/integrations/components/guides/GuideStepFields.tsx',
  'src/features/integrations/components/planos/PlanBenefitsField.tsx',
  'src/features/integrations/components/planos/PlanAnnualPriceFields.tsx',
]

describe('fieldsets dos editores de integração encolhem com a tela (ZC-57)', () => {
  it.each(FILES)('%s: todo <fieldset> tem min-w-0', (file) => {
    const source = readFileSync(join(process.cwd(), file), 'utf8')
    const fieldsets = source.match(/<fieldset\b[^>]*>/g) ?? []
    expect(fieldsets.length).toBeGreaterThan(0)
    for (const tag of fieldsets) expect(tag).toMatch(/className="[^"]*\bmin-w-0\b/)
  })
})
