import { describe, expect, it } from 'vitest'
import dynamicIconImports from 'lucide-react/dynamicIconImports'
import { LUCIDE_ICON_NAMES } from '@/lib/companies/lucide-icon-names'
import { DEFAULT_COMPANY_ICON, LEGACY_COMPANY_ICONS } from '@/lib/companies/identity'
import { isCompanyIconId, resolveCompanyIconName } from '@/lib/companies/icon-catalog'

describe('catálogo de ícones da empresa (ZC-22)', () => {
  it('a lista gerada é a do lucide instalado, sem repetidos (desatualizada: npx tsx scripts/generate-lucide-icon-names.ts)', () => {
    expect([...LUCIDE_ICON_NAMES]).toEqual(Object.keys(dynamicIconImports).sort())
    expect(new Set(LUCIDE_ICON_NAMES).size).toBe(LUCIDE_ICON_NAMES.length)
    expect(LUCIDE_ICON_NAMES.length).toBeGreaterThan(1000)
  })

  it('os 10 apelidos antigos apontam para ícones existentes e o padrão continua o prédio', () => {
    expect(Object.keys(LEGACY_COMPANY_ICONS)).toHaveLength(10)
    for (const { name } of Object.values(LEGACY_COMPANY_ICONS)) expect(LUCIDE_ICON_NAMES).toContain(name)
    expect(DEFAULT_COMPANY_ICON).toBe('predio')
  })

  it('aceita apelido antigo e nome do lucide; recusa o resto', () => {
    expect(isCompanyIconId('trator')).toBe(true)
    expect(isCompanyIconId('rocket')).toBe(true)
    expect(isCompanyIconId('building-2')).toBe(true)
    for (const invalid of ['foguete', '', 'Building2', 'toString', 'constructor', null, 42]) expect(isCompanyIconId(invalid)).toBe(false)
  })

  it('resolve o ícone a desenhar: apelido → lucide; desconhecido ou ausente → prédio', () => {
    expect(resolveCompanyIconName('caminhao')).toBe('truck')
    expect(resolveCompanyIconName('rocket')).toBe('rocket')
    expect(resolveCompanyIconName('foguete')).toBe('building-2')
    expect(resolveCompanyIconName(undefined)).toBe('building-2')
    expect(resolveCompanyIconName(null)).toBe('building-2')
  })
})
