import { describe, expect, it } from 'vitest'
import { CUSTOM_FIELD_TYPES } from '@/features/custom-fields/constants'
import { customFieldLink } from '@/features/custom-fields/utils/link'

const texto = { tipo: 'texto' as const }

describe('link no valor de campo Texto (ZC-68)', () => {
  it.each([
    ['https://zaturno.com.br', 'https://zaturno.com.br'],
    ['http://zaturno.com.br', 'http://zaturno.com.br'],
    ['www.zaturno.com.br', 'https://www.zaturno.com.br'],
    ['zaturno.com.br', 'https://zaturno.com.br'],
    ['HTTPS://Zaturno.com.br/contato', 'HTTPS://Zaturno.com.br/contato'],
    ['zaturno.com.br/contato?x=1', 'https://zaturno.com.br/contato?x=1'],
    ['www.loja.tur', 'https://www.loja.tur'],
    ['mit.edu', 'https://mit.edu'],
    ['ikea.es', 'https://ikea.es'],
    ['bbc.co.uk', 'https://bbc.co.uk'],
    ['zaturno.cloud', 'https://zaturno.cloud'],
    ['zaturno.com.br:8080', 'https://zaturno.com.br:8080'],
    ['zaturno.com.br:8080/loja?x=1', 'https://zaturno.com.br:8080/loja?x=1'],
    ['https://zaturno.com.br:8443', 'https://zaturno.com.br:8443'],
  ])('%s vira link para %s, com o valor gravado como rótulo', (value, href) => {
    expect(customFieldLink(texto, value)).toEqual({ href, texto: value })
  })

  it('espaços nas pontas: o endereço sai aparado e o rótulo é o valor como foi gravado', () => {
    expect(customFieldLink(texto, '  zaturno.com.br ')).toEqual({ href: 'https://zaturno.com.br', texto: '  zaturno.com.br ' })
  })

  it.each([
    'zaturno',
    'www.',
    'zaturno.',
    'www.zaturno.',
    'joao.silva',
    'obs.importante',
    'loja.tur',
    'Visitar zaturno.com.br amanhã',
    'a.com, b.com',
    'a.com;b.com',
    'https://a.comhttps://b.com',
    'contato@zaturno.com.br',
    'javascript:alert(1)',
    'mailto:contato@zaturno.com.br',
    'ftp://zaturno.com.br',
    '1.250',
    '1.5',
    'R$ 1.250,00',
    '-zaturno.com.br',
    'https://zaturno',
    'zaturno.com.br:abc',
    'localhost:3000',
    'tel:4533221100',
    '',
    '   ',
  ])('%j continua texto', (value) => {
    expect(customFieldLink(texto, value)).toBeNull()
  })

  it('só campo Texto: os demais tipos nunca viram link, mesmo com valor de site', () => {
    for (const tipo of CUSTOM_FIELD_TYPES.filter((type) => type !== 'texto')) {
      expect(customFieldLink({ tipo }, 'zaturno.com.br')).toBeNull()
      expect(customFieldLink({ tipo }, ['zaturno.com.br'])).toBeNull()
    }
    expect(customFieldLink(texto, null)).toBeNull()
    expect(customFieldLink(texto, undefined)).toBeNull()
  })
})
