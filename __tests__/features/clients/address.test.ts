import { describe, expect, it } from 'vitest'
import { formatAddress } from '@/features/clients/utils/address'

describe('endereço do cliente numa linha', () => {
  it('junta logradouro, complemento, bairro e CEP formatado, pulando o que falta', () => {
    expect(formatAddress({ logradouro: 'RUA EXEMPLO, 100', complemento: 'SALA 2', bairro: 'CENTRO', cep: '01310100' })).toBe('RUA EXEMPLO, 100 · SALA 2 · CENTRO · CEP 01310-100')
    expect(formatAddress({ logradouro: 'RUA EXEMPLO, 100', complemento: '', bairro: 'CENTRO', cep: '' })).toBe('RUA EXEMPLO, 100 · CENTRO')
  })

  it('sem logradouro não há endereço', () => {
    expect(formatAddress(null)).toBeNull()
    expect(formatAddress({ logradouro: '', complemento: '', bairro: 'CENTRO', cep: '01310100' })).toBeNull()
  })
})
