import { createHash } from 'crypto'
import { describe, expect, it } from 'vitest'
import { hashedEmail, hashedPhone, matchData, protectSignals, safePage } from '@/features/marketing/conversions/destinations/meta-web/signals'

/** Sinais da Meta Ads (ZC-99). */

const sha = (value: string) => createHash('sha256').update(value).digest('hex')
const origens = ['https://acme.com.br']
const input = { em: null, pagina: 'https://acme.com.br/contato', navegador: ' Mozilla/5.0 ', fbc: 'fb.1.1767182400000.AbC-1_x', fbp: 'fb.1.1767182400000.123456', pixel: { id: '77777', evento: 'Lead' } }

describe('página da conversão', () => {
  it('aceita só o endereço autorizado, sem parâmetros', () => {
    expect(safePage('https://acme.com.br/contato', origens)).toBe('https://acme.com.br/contato')
    expect(safePage('https://acme.com.br/contato?email=a@b.com#x', origens)).toBe('https://acme.com.br/contato')
    expect(safePage('https://outro.com.br/contato', origens)).toBeNull()
    expect(safePage('https://user:pw@acme.com.br/contato', origens)).toBeNull()
    expect(safePage('nada', origens)).toBeNull()
  })

  it('recusa caminho com dado pessoal, mesmo codificado ou com separadores', () => {
    for (const path of ['maria@acme.com', 'maria%40acme.com', '5545999887766', '45-99988-7766', '%E0%A4%A']) expect(safePage(`https://acme.com.br/obrigado/${path}`, origens)).toBeNull()
  })
})

describe('proteção dos sinais', () => {
  it('guarda só valores no formato da Meta', () => {
    expect(protectSignals(input, origens)).toEqual({ pagina: 'https://acme.com.br/contato', navegador: 'Mozilla/5.0', fbc: input.fbc, fbp: input.fbp, pixel: input.pixel })
    expect(protectSignals({ ...input, fbc: 'maria@acme.com', fbp: 'fb.1.x', navegador: null }, origens)).toMatchObject({ fbc: null, fbp: null, navegador: null })
  })

  it('normaliza antes do SHA-256 e ignora o que não é válido', () => {
    expect(hashedEmail('  Maria@Acme.COM ')).toBe(sha('maria@acme.com'))
    expect(hashedPhone('+55 (45) 99988-7766')).toBe(sha('5545999887766'))
    expect(hashedEmail('sem-arroba')).toBeNull()
    expect(hashedPhone('123')).toBeNull()
  })

  it('sem sinais do visitante, sai só o contato; nada vai em texto aberto', () => {
    const contact = { email: 'maria@acme.com', celular: '5545999887766' }
    expect(matchData(contact, null)).toEqual({ em: [sha('maria@acme.com')], ph: [sha('5545999887766')] })
    const full = matchData(contact, protectSignals(input, origens))
    expect(full).toMatchObject({ fbc: input.fbc, fbp: input.fbp, client_user_agent: 'Mozilla/5.0' })
    expect(JSON.stringify(full)).not.toMatch(/maria|99988/)
    expect(matchData(null, null)).toEqual({})
  })
})
