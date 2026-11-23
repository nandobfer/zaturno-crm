import { describe, expect, it } from 'vitest'
import { COMPANY_ICON_OPTIONS, companyIconOption, humanizeIconName, searchCompanyIcons } from '@/features/companies/utils/company-icon-search'
import { LUCIDE_ICON_NAMES } from '@/lib/companies/lucide-icon-names'

const names = (term: string) => searchCompanyIcons(term).map((option) => option.name)

describe('busca do seletor de ícone da empresa (ZC-22)', () => {
  it('sem busca: todos os ícones do lucide, uma vez cada, com os 10 de antes primeiro', () => {
    expect(COMPANY_ICON_OPTIONS).toHaveLength(LUCIDE_ICON_NAMES.length)
    expect(new Set(COMPANY_ICON_OPTIONS.map((option) => option.name)).size).toBe(LUCIDE_ICON_NAMES.length)
    expect(names('').slice(0, 3)).toEqual(['building-2', 'store', 'car'])
    expect(COMPANY_ICON_OPTIONS[0]!.label).toBe('Prédio')
  })

  it('nome em pt-BR: apelido antigo, termo do registro do DS e, sem tradução, o nome do lucide legível', () => {
    expect(companyIconOption('truck').label).toBe('Caminhão')
    expect(companyIconOption('receipt').label).toBe('Nota fiscal')
    expect(companyIconOption('shopping-bag').label).toBe('Shopping bag')
    expect(humanizeIconName('circle-dollar-sign')).toBe('Circle dollar sign')
  })

  it('acha pelo nome em pt-BR (com ou sem acento), pelo termo e pelo nome do lucide', () => {
    expect(names('caminhão')[0]).toBe('truck')
    expect(names('caminhao')[0]).toBe('truck')
    expect(names('frete')).toContain('truck')
    expect(names('shopping')).toContain('shopping-bag')
    expect(names('rocket')[0]).toBe('rocket')
  })

  it('tolera erro de digitação leve e devolve vazio sem resultado', () => {
    expect(names('tratorr')).toContain('tractor')
    expect(names('zzqqxxww')).toEqual([])
  })
})
