import { describe, expect, it } from 'vitest'
import { detectOptOut, looksLikePriceQuestion } from '@/features/conversations/utils/opt-out'

describe('detector de descadastro (FR-039)', () => {
  it.each(['sair', 'Pare', 'PARE!', 'descadastrar', 'cancelar', 'quero sair', 'pode parar', 'para'])('"%s" é opt-out', (text) => {
    expect(detectOptOut(text)).toBe('opt_out')
  })

  it.each([
    'Não quero receber essas mensagens',
    'por favor tira meu número da lista de vocês',
    'Parem de mandar mensagem',
    'me descadastra daí',
  ])('frase "%s" é opt-out em qualquer ponto', (text) => {
    expect(detectOptOut(text)).toBe('opt_out')
  })

  it('"não tenho interesse" é opt-out fora de conversa de preço, mas não dentro dela', () => {
    expect(detectOptOut('não tenho interesse')).toBe('opt_out')
    expect(detectOptOut('não tenho interesse', { priceContext: true })).toBeNull()
  })

  it('palavra-chave com objeto de negócio não é descadastro', () => {
    expect(detectOptOut('quero cancelar o pedido')).toBeNull()
    expect(detectOptOut('para quando é a entrega?')).toBeNull()
    expect(detectOptOut('Bom dia, qual o preço do produto?')).toBeNull()
  })

  it('consentimento ("onde pegou meu número") é detectado', () => {
    expect(detectOptOut('Onde pegou meu número??')).toBe('consentimento')
    expect(detectOptOut('quem te passou meu numero')).toBe('consentimento')
  })

  it('reconhece pergunta de preço para o contexto', () => {
    expect(looksLikePriceQuestion('qual o valor à vista?')).toBe(true)
    expect(looksLikePriceQuestion('bom dia')).toBe(false)
  })
})
