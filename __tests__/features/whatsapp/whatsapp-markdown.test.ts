import { describe, expect, it } from 'vitest'
import { parseInline, parseWhatsAppText, stripWhatsAppFormatting } from '@/features/whatsapp/utils/whatsapp-markdown'

describe('formatação do WhatsApp', () => {
  it('negrito, itálico, tachado e código, inclusive aninhados', () => {
    expect(parseInline('Olá *Ana*, veja _isto_ e ~aquilo~ com `code`')).toEqual([
      { type: 'text', text: 'Olá ' },
      { type: 'bold', children: [{ type: 'text', text: 'Ana' }] },
      { type: 'text', text: ', veja ' },
      { type: 'italic', children: [{ type: 'text', text: 'isto' }] },
      { type: 'text', text: ' e ' },
      { type: 'strike', children: [{ type: 'text', text: 'aquilo' }] },
      { type: 'text', text: ' com ' },
      { type: 'code', text: 'code' },
    ])
    expect(parseInline('*_forte_*')).toEqual([{ type: 'bold', children: [{ type: 'italic', children: [{ type: 'text', text: 'forte' }] }] }])
  })

  it('segue as regras do app: sem espaço colado ao marcador, sem letra antes/depois, sem atravessar linhas', () => {
    expect(parseInline('* não *')).toEqual([{ type: 'text', text: '* não *' }])
    expect(parseInline('2*3*4')).toEqual([{ type: 'text', text: '2*3*4' }])
    expect(parseInline('arquivo_nome_final')).toEqual([{ type: 'text', text: 'arquivo_nome_final' }])
    expect(parseInline('*abre\nfecha*')).toEqual([{ type: 'text', text: '*abre\nfecha*' }])
    expect(parseInline('**')).toEqual([{ type: 'text', text: '**' }])
  })

  it('citação, listas e bloco monoespaçado de várias linhas', () => {
    const blocks = parseWhatsAppText('Oi\n> citado\n* um\n- dois\n3. três\n4. quatro\n```\nlinha 1\nlinha 2\n```\nfim')
    expect(blocks.map((block) => block.type)).toEqual(['paragraph', 'quote', 'bullets', 'numbered', 'mono', 'paragraph'])
    expect(blocks[3]).toMatchObject({ type: 'numbered', start: 3 })
    expect(blocks[4]).toEqual({ type: 'mono', text: 'linha 1\nlinha 2' })
  })

  it('``` na mesma linha é monoespaçado em linha; texto sem marcadores para leitura', () => {
    expect(parseInline('use ```npm i``` agora')[1]).toEqual({ type: 'mono', text: 'npm i' })
    expect(stripWhatsAppFormatting('Olá *Ana*, _tudo_ ~bem~?')).toBe('Olá Ana, tudo bem?')
  })

  it('prévia da última mensagem: tira negrito, itálico, riscado e monoespaçado (GO-DEV-807)', () => {
    expect(stripWhatsAppFormatting('*BLACK FRIDAY INGÁ*')).toBe('BLACK FRIDAY INGÁ')
    expect(stripWhatsAppFormatting('_promoção_')).toBe('promoção')
    expect(stripWhatsAppFormatting('~R$ 500~')).toBe('R$ 500')
    expect(stripWhatsAppFormatting('```código```')).toBe('código')
    expect(stripWhatsAppFormatting('```linha 1\nlinha 2```')).toBe('linha 1\nlinha 2')
    expect(stripWhatsAppFormatting('*Oferta*\nAté _sexta_')).toBe('Oferta\nAté sexta')
  })

  it('símbolos soltos que não formam formatação continuam como estão', () => {
    expect(stripWhatsAppFormatting('5 * 2')).toBe('5 * 2')
    expect(stripWhatsAppFormatting('*BLACK FRI')).toBe('*BLACK FRI')
    expect(stripWhatsAppFormatting('arquivo_nome_final')).toBe('arquivo_nome_final')
  })
})
