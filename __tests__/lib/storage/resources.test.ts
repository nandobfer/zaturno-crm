import { describe, expect, it } from 'vitest'
import { storageKeyInfo, storageResourceLabel } from '@/lib/storage/resources'

const ID = 'a'.repeat(24)

describe('storageKeyInfo', () => {
  it.each([
    [`companies/${ID}/logo-1700000000.png`, 'logo'],
    [`companies/${ID}/conversations/c1/in-m1-foto.jpg`, 'conversations'],
    [`companies/${ID}/campaigns/header-media/x.png`, 'campaign-header-media'],
    [`companies/${ID}/products/p1/imagem-1.png`, 'products'],
    [`companies/${ID}/proposal-templates/t1/imagem-1.png`, 'proposal-templates'],
    [`companies/${ID}/proposals/p1/proposta.pdf`, 'proposals'],
    [`companies/${ID}/quotes/q1/cotacao.pdf`, 'quotes'],
    [`companies/${ID}/algo-novo/x.bin`, 'other'],
  ])('%s → %s, com a empresa da chave', (key, resource) => {
    expect(storageKeyInfo(key)).toEqual({ companyId: ID, resource })
  })

  it('chave sem empresa válida fica "sem empresa" (fora do padrão)', () => {
    expect(storageKeyInfo('companies/system/teste/teste.png')).toEqual({ companyId: null, resource: 'other' })
    expect(storageKeyInfo('outra/coisa.png')).toEqual({ companyId: null, resource: 'other' })
    expect(storageKeyInfo(`companies/${ID}/../x/products/a.png`)).toEqual({ companyId: null, resource: 'other' })
  })

  it('rótulo em pt-BR; id desconhecido aparece como está', () => {
    expect(storageResourceLabel('quotes')).toBe('PDFs de cotações')
    expect(storageResourceLabel('novo')).toBe('novo')
    expect(storageResourceLabel(null)).toBe('Outros')
  })
})
