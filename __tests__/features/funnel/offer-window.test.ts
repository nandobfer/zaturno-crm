import { describe, expect, it } from 'vitest'
import { maxDaysUntil, offerWindowIssue, offerWindowMessage, offerWindowOf } from '@/features/funnel/utils/offer-window'
import { formatQuoteCode, quoteCaption, quoteLabel } from '@/features/funnel/utils/quote-code'
import { fitImage, imageSize } from '@/features/proposals/pdf/image-size'
import { inGender } from '@/features/proposals/constants'
import { insertAtCursor } from '@/features/proposals/utils/insert-at-cursor'
import { variableToken } from '@/features/proposals/variable-sources'

const NOW = new Date('2026-10-14T12:00:00Z')
const DAY = 24 * 60 * 60 * 1000
const item = (over: Record<string, unknown> = {}) => ({ itemId: 'i1', descricao: 'Pneu', ofertaNome: 'Queima', fim: new Date(NOW.getTime() + 3 * DAY + 1000), encerrada: false, ...over })

describe('janela das ofertas da cotação (D3)', () => {
  it('a oferta que termina primeiro limita o prazo; sem fim não limita', () => {
    const window = offerWindowOf([item(), item({ itemId: 'i2', ofertaNome: 'Longa', fim: new Date(NOW.getTime() + 30 * DAY) }), item({ itemId: 'i3', fim: null })])
    expect(window.proxima).toMatchObject({ itemId: 'i1', ofertaNome: 'Queima' })
    expect(maxDaysUntil(window.proxima!.fim, NOW)).toBe(3)
    expect(offerWindowIssue(window, 3, NOW)).toBeNull()
    expect(offerWindowIssue(window, null, NOW)).toBeNull()
    const issue = offerWindowIssue(window, 7, NOW)
    expect(issue).toMatchObject({ code: 'VALIDITY_EXCEEDS_OFFER', maxDias: 3, ofertaNome: 'Queima' })
    expect(offerWindowMessage(issue!, 'proposta')).toBe('A validade máxima desta proposta é de 3 dias (até 17/10/2026), quando termina a oferta Queima de Pneu. Reduza o prazo, atualize o preço ou remova o produto.')
    expect(offerWindowMessage(issue!, 'cotação')).toContain('O prazo máximo desta cotação é de 3 dias')
  })

  it('oferta encerrada bloqueia mesmo sem prazo, com as saídas', () => {
    const issue = offerWindowIssue(offerWindowOf([item({ encerrada: true })]), null, NOW)
    expect(issue).toEqual({ code: 'OFFER_ENDED', itens: [{ itemId: 'i1', descricao: 'Pneu', ofertaNome: 'Queima' }] })
    expect(offerWindowMessage(issue!, 'proposta')).toBe('A oferta deste item terminou: Pneu (Queima). Atualize o preço ou remova o produto para continuar.')
  })

  it('sem itens com oferta não há limite', () => {
    expect(offerWindowIssue(offerWindowOf([]), 365, NOW)).toBeNull()
  })
})

describe('código e textos da cotação', () => {
  it('código COT- com 6 dígitos; cotação antiga sem código mostra o início do id', () => {
    expect(formatQuoteCode(45)).toBe('COT-000045')
    expect(quoteLabel({ codigo: 'COT-000045', id: 'x' })).toBe('COT-000045')
    expect(quoteLabel({ codigo: null, id: 'b0000000000000000000abcd' })).toBe('Cotação 00ABCD')
  })

  it('mensagem padrão do envio (MSG-053)', () => {
    expect(quoteCaption('Marcos Oliveira', 'COT-000045', 3, 1250)).toBe(`Olá, Marcos! Segue a cotação COT-000045 com 3 itens, total de ${(1250).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}.`)
  })
})

describe('apoios das propostas', () => {
  it('concordância pelo artigo da categoria (RN-039)', () => {
    expect(inGender('Enviada', 'o')).toBe('Enviado')
    expect(inGender('Enviada', 'a')).toBe('Enviada')
    expect(inGender('Entregue', 'o')).toBe('Entregue')
  })

  it('imagem do topo: altura máxima com a proporção original, nunca ampliada (PNG)', () => {
    const png = Buffer.alloc(24)
    png.writeUInt32BE(0x89504e47, 0)
    png.writeUInt32BE(1600, 16)
    png.writeUInt32BE(500, 20)
    expect(imageSize(png)).toEqual({ width: 1600, height: 500 })
    expect(fitImage({ width: 1600, height: 500 }, 515, 68)).toEqual({ width: 217.6, height: 68 })
    expect(fitImage({ width: 40, height: 20 }, 515, 68)).toEqual({ width: 30, height: 15 })
    expect(fitImage({ width: 5000, height: 100 }, 515, 68)).toEqual({ width: 515, height: 10.3 })
  })

  it('SourcePicker insere a variável no cursor; a tabela de itens entra em linha própria', () => {
    expect(variableToken({ tipo: 'cliente', campo: 'cliente.cidade' })).toBe('{{cliente.cidade}}')
    expect(variableToken({ tipo: 'texto' })).toBeNull()
    expect(insertAtCursor('Olá !', '{{contato.primeiroNome}}', 4, 4)).toEqual({ text: 'Olá {{contato.primeiroNome}}!', cursor: 28 })
    expect(insertAtCursor('AB', '{{itens}}', 1, 1).text).toBe('A\n{{itens}}\nB')
  })
})
