import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * Camadas (#191): listas, menus e dicas dos componentes antigos (`src/components/ui`) abrem acima do modal do DS
 * (`z-modal`, 400). Com `z-50`, um combobox antigo abriria atrás do modal.
 */
const FLOATING = ['popover', 'select', 'dropdown-menu', 'context-menu', 'tooltip']

describe('listas e menus antigos abrem acima do modal do DS', () => {
  it.each(FLOATING)('ui/%s usa a camada do DS, não z-50', (name) => {
    const source = readFileSync(join(process.cwd(), 'src/components/ui', `${name}.tsx`), 'utf8')
    expect(source).not.toMatch(/\bz-50\b/)
    expect(source).toMatch(/\bz-(popover|tooltip)\b/)
  })
})
