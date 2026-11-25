import { describe, expect, it } from 'vitest'
import { clientTipoPessoa, formatDocument, isValidCnpj, isValidCpf, normalizeDocument } from '@/features/clients/utils/document'
import { canonicalizeChannelNumber, contactPhoneKind, formatContactPhone, normalizePhone } from '@/features/clients/utils/phone'
import { buildClientSearch, searchRegex } from '@/features/clients/utils/search'

describe('documento (CNPJ/CPF)', () => {
  it('aceita CNPJ e CPF válidos, com ou sem máscara, e guarda só dígitos', () => {
    expect(normalizeDocument('11.222.333/0001-81')).toBe('11222333000181')
    expect(normalizeDocument('529.982.247-25')).toBe('52998224725')
    expect(isValidCnpj('11444777000161')).toBe(true)
    expect(isValidCpf('52998224725')).toBe(true)
  })

  it('recusa dígito verificador errado, tamanho errado e sequências repetidas', () => {
    expect(normalizeDocument('11.222.333/0001-82')).toBeNull()
    expect(normalizeDocument('529.982.247-24')).toBeNull()
    expect(normalizeDocument('11111111111')).toBeNull()
    expect(normalizeDocument('00000000000000')).toBeNull()
    expect(normalizeDocument('123')).toBeNull()
    expect(normalizeDocument(null)).toBeNull()
  })

  it('recupera zeros à esquerda perdidos pela planilha (célula numérica)', () => {
    // CPF 012.345.678-90 lido como número 1234567890
    expect(normalizeDocument(1234567890)).toBe('01234567890')
  })

  it('formata para exibição', () => {
    expect(formatDocument('11222333000181')).toBe('11.222.333/0001-81')
    expect(formatDocument('52998224725')).toBe('529.982.247-25')
  })

  it('cliente sem documento (ZC-43): exibição vazia, nunca null/undefined', () => {
    expect(formatDocument(null)).toBe('')
    expect(formatDocument(undefined)).toBe('')
    expect(formatDocument('')).toBe('')
  })

  it('tipo de pessoa: o gravado prevalece; sem ele, deduzido do documento (ZC-43)', () => {
    expect(clientTipoPessoa({ tipoPessoa: 'pf', documento: null })).toBe('pf')
    expect(clientTipoPessoa({ tipoPessoa: 'pj', documento: null })).toBe('pj')
    expect(clientTipoPessoa({ documento: '52998224725' })).toBe('pf')
    expect(clientTipoPessoa({ documento: '11222333000181' })).toBe('pj')
    expect(clientTipoPessoa({ documento: null })).toBe('pj')
  })
})

describe('telefone E.164 (mesma normalização do canal WhatsApp)', () => {
  it('celular com DDD vira 55 + DDD + número e serve para WhatsApp', () => {
    expect(normalizePhone('(41) 99999-0000')).toEqual({ e164: '5541999990000', whatsappValido: true })
    expect(normalizePhone('+55 41 99999-0000')).toEqual({ e164: '5541999990000', whatsappValido: true })
  })

  it('celular antigo sem o 9º dígito recebe o 9 após o DDD', () => {
    expect(normalizePhone('41 8888-7777')).toEqual({ e164: '5541988887777', whatsappValido: true })
    expect(canonicalizeChannelNumber('551188887777')).toBe('5511988887777')
  })

  it('fixo é padronizado mas não serve para WhatsApp', () => {
    expect(normalizePhone('(41) 3333-4444').whatsappValido).toBe(false)
  })

  it('DDD inexistente ou número curto é inválido', () => {
    expect(normalizePhone('(20) 99999-0000')).toEqual({ e164: null, whatsappValido: false })
    expect(normalizePhone('9999')).toEqual({ e164: null, whatsappValido: false })
    expect(normalizePhone('')).toEqual({ e164: null, whatsappValido: false })
  })

  it('número internacional com + é aceito como está', () => {
    expect(normalizePhone('+1 415 555 2671')).toEqual({ e164: '14155552671', whatsappValido: true })
  })
})

describe('exibição do telefone do contato', () => {
  it('fixo gravado com o 9 inserido volta ao número original e é marcado como fixo', () => {
    // Números fictícios. O fixo (45) 3322-1100 é gravado como 5545933221100 (com o 9 inserido).
    const fixo = normalizePhone('4533221100')
    expect(fixo).toEqual({ e164: '5545933221100', whatsappValido: false })
    expect(contactPhoneKind(fixo.e164!, fixo.whatsappValido)).toBe('fixo')
    expect(formatContactPhone(fixo.e164!, fixo.whatsappValido)).toBe('+55 (45) 3322-1100')
  })

  it('celular de WhatsApp continua igual; outro número sem WhatsApp não vira fixo', () => {
    expect(contactPhoneKind('5545999887766', true)).toBe('whatsapp')
    expect(formatContactPhone('5545999887766', true)).toBe('+55 (45) 99988-7766')
    expect(contactPhoneKind('351912345678', false)).toBe('invalido')
  })
})

describe('busca normalizada', () => {
  it('ignora acento e caixa e encontra documento digitado com máscara', () => {
    const busca = buildClientSearch({ razaoSocial: 'Transportes São João', nomeFantasia: null, documento: '11222333000181', cidade: 'Curitiba' })
    expect(busca).toContain('transportes sao joao')
    expect(searchRegex('SÃO JOÃO')!.test(busca)).toBe(true)
    expect(searchRegex('11.222.333')!.test(busca)).toBe(true)
  })
})
