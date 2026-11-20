import { describe, expect, it } from 'vitest'
import { attachmentDisposition, inlineDisposition } from '@/lib/api/content-disposition'

describe('attachmentDisposition (nome do arquivo baixado)', () => {
  it('nome ASCII: filename igual ao original e filename* codificado', () => {
    expect(attachmentDisposition('Cotacao-COT-000045.pdf')).toBe(`attachment; filename="Cotacao-COT-000045.pdf"; filename*=UTF-8''Cotacao-COT-000045.pdf`)
  })

  it('nome com acento e espaço: filename sem acento e filename* em UTF-8', () => {
    expect(attachmentDisposition('Orçamento 000124.pdf')).toBe(`attachment; filename="Orcamento 000124.pdf"; filename*=UTF-8''Or%C3%A7amento%20000124.pdf`)
  })

  it('aspas e barras não quebram o cabeçalho', () => {
    expect(attachmentDisposition('a"b/c\\d.pdf')).toMatch(/^attachment; filename="a_b_c_d\.pdf"; filename\*=UTF-8''a%22b%2Fc%5Cd\.pdf$/)
  })

  it('inline (abrir no navegador) usa o mesmo nome seguro', () => {
    expect(inlineDisposition('Orçamento 000124.pdf')).toBe(`inline; filename="Orcamento 000124.pdf"; filename*=UTF-8''Or%C3%A7amento%20000124.pdf`)
  })
})
