import { describe, expect, it } from 'vitest'
import { suggestCompanySlug } from '@/features/companies/utils/slug'

describe('sugestão do identificador pelo nome da empresa (ZC-11)', () => {
  it('minúsculas, sem acento, hífen no lugar do resto', () => {
    expect(suggestCompanySlug('Padaria São João')).toBe('padaria-sao-joao')
    expect(suggestCompanySlug('  ACME & Cia.  Ltda ')).toBe('acme-cia-ltda')
  })

  it('até 40 caracteres, sem hífen sobrando na ponta', () => {
    const slug = suggestCompanySlug('Distribuidora de Materiais de Construção Paraná Norte')
    expect(slug.length).toBeLessThanOrEqual(40)
    expect(slug.endsWith('-')).toBe(false)
    expect(slug.startsWith('distribuidora-de-materiais')).toBe(true)
  })

  it('curto demais ou reservado: vazio (a pessoa digita o seu)', () => {
    expect(suggestCompanySlug('A')).toBe('')
    expect(suggestCompanySlug('Início')).toBe('')
    expect(suggestCompanySlug('!!!')).toBe('')
  })
})
