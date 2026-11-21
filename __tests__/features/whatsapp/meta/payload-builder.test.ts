import { describe, expect, it } from 'vitest'
import { buildMetaPayload, mediaLinksOf, truncateForMetaLimit } from '@/features/whatsapp/meta/payload-builder'

const TO = '5541999990000'
const buttons = (n: number, title = 'Opção') => Array.from({ length: n }, (_, i) => ({ id: `b${i + 1}`, title: `${title} ${i + 1}` }))

describe('truncateForMetaLimit', () => {
  it('mantém texto dentro do limite e corta com reticências o que passa', () => {
    expect(truncateForMetaLimit('curto', 20)).toBe('curto')
    expect(truncateForMetaLimit('a'.repeat(25), 20)).toBe(`${'a'.repeat(17)}...`)
    expect(truncateForMetaLimit('abcdef', 3)).toBe('abc')
  })
})

describe('buildMetaPayload', () => {
  it('texto: envelope da Cloud API com preview_url opcional', () => {
    const { body, messageType } = buildMetaPayload(TO, { type: 'text', text: 'Olá', previewUrl: true })
    expect(messageType).toBe('text')
    expect(body).toEqual({ messaging_product: 'whatsapp', recipient_type: 'individual', to: TO, type: 'text', text: { body: 'Olá', preview_url: true } })
    expect(buildMetaPayload(TO, { type: 'text', text: 'Oi' }).body.text).toEqual({ body: 'Oi' })
  })

  it('resposta a uma mensagem vai em context.message_id', () => {
    const { body } = buildMetaPayload(TO, { type: 'text', text: 'Oi', replyToMessageId: 'wamid.X' })
    expect(body.context).toEqual({ message_id: 'wamid.X' })
  })

  it('template: parâmetros posicionais em ordem numérica, cabeçalho de texto e idioma padrão pt_BR', () => {
    const { body } = buildMetaPayload(TO, {
      type: 'template',
      templateName: 'boas_vindas',
      parameters: { '10': 'dez', '2': 'dois', '1': 'um' },
      headerParameters: { '1': 'Cabeçalho' },
    })
    expect(body.template).toEqual({
      name: 'boas_vindas',
      language: { code: 'pt_BR' },
      components: [
        { type: 'header', parameters: [{ type: 'text', text: 'Cabeçalho' }] },
        { type: 'body', parameters: [{ type: 'text', text: 'um' }, { type: 'text', text: 'dois' }, { type: 'text', text: 'dez' }] },
      ],
    })
  })

  it('template sem parâmetros não envia components', () => {
    const { body } = buildMetaPayload(TO, { type: 'template', templateName: 't', parameters: {}, language: 'en_US' })
    expect(body.template).toEqual({ name: 't', language: { code: 'en_US' } })
  })

  it('template com mídia no cabeçalho: link ou id já enviado à Meta', () => {
    const instruction = { type: 'template' as const, templateName: 't', parameters: {}, headerMedia: { type: 'document' as const, link: 'https://s3/doc.pdf?sig=1', fileName: 'Proposta.pdf' } }
    const byLink = buildMetaPayload(TO, instruction).body.template as { components: unknown[] }
    expect(byLink.components[0]).toEqual({ type: 'header', parameters: [{ type: 'document', document: { link: 'https://s3/doc.pdf?sig=1', filename: 'Proposta.pdf' } }] })
    const byId = buildMetaPayload(TO, instruction, { 'https://s3/doc.pdf?sig=1': 'MEDIA1' })
    expect((byId.body.template as { components: unknown[] }).components[0]).toEqual({ type: 'header', parameters: [{ type: 'document', document: { id: 'MEDIA1', filename: 'Proposta.pdf' } }] })
  })

  it('template com botões: url, copy_code e quick_reply com índice em texto', () => {
    const { body } = buildMetaPayload(TO, {
      type: 'template',
      templateName: 't',
      parameters: {},
      buttonParameters: [
        { index: 0, subType: 'url', value: 'abc' },
        { index: 1, subType: 'copy_code', value: 'CUPOM10' },
        { index: 2, subType: 'quick_reply', value: 'SIM' },
      ],
    })
    expect((body.template as { components: unknown[] }).components).toEqual([
      { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: 'abc' }] },
      { type: 'button', sub_type: 'copy_code', index: '1', parameters: [{ type: 'coupon_code', coupon_code: 'CUPOM10' }] },
      { type: 'button', sub_type: 'quick_reply', index: '2', parameters: [{ type: 'payload', payload: 'SIM' }] },
    ])
  })

  it('mídia: imagem com legenda, documento com nome, áudio sem legenda e "other" como documento', () => {
    const image = buildMetaPayload(TO, { type: 'media', mediaType: 'image', mimeType: 'image/png', referenceUrl: 'https://s3/a.png?sig=x', caption: 'Foto' })
    expect(image.body.image).toEqual({ link: 'https://s3/a.png?sig=x', caption: 'Foto' })
    expect(image.summary.media).toBe('https://s3/a.png')

    const doc = buildMetaPayload(TO, { type: 'media', mediaType: 'document', mimeType: 'application/pdf', referenceUrl: 'https://s3/a.pdf', caption: 'Veja', fileName: 'a.pdf' })
    expect(doc.body.document).toEqual({ link: 'https://s3/a.pdf', caption: 'Veja', filename: 'a.pdf' })

    const audio = buildMetaPayload(TO, { type: 'media', mediaType: 'audio', mimeType: 'audio/ogg', referenceUrl: 'https://s3/a.ogg', caption: 'ignorada' }, { 'https://s3/a.ogg': 'M9' })
    expect(audio.messageType).toBe('audio')
    expect(audio.body.audio).toEqual({ id: 'M9' })
    expect(audio.summary.media).toBe('id:M9')

    const other = buildMetaPayload(TO, { type: 'media', mediaType: 'other', mimeType: 'application/zip', referenceUrl: 'https://s3/a.zip', fileName: 'a.zip' })
    expect(other.messageType).toBe('document')
    expect(other.body.document).toEqual({ link: 'https://s3/a.zip', filename: 'a.zip' })
  })

  it('1 a 3 botões: interativo "button" com títulos cortados em 20', () => {
    const { body } = buildMetaPayload(TO, { type: 'interactive_buttons', body: 'Escolha', footer: 'Rodapé', buttons: [{ id: 'sim', title: 'Um título muito comprido demais' }, { id: 'nao', title: 'Não' }] })
    expect(body.type).toBe('interactive')
    expect(body.interactive).toEqual({
      type: 'button',
      body: { text: 'Escolha' },
      footer: { text: 'Rodapé' },
      action: {
        buttons: [
          { type: 'reply', reply: { id: 'sim', title: 'Um título muito c...' } },
          { type: 'reply', reply: { id: 'nao', title: 'Não' } },
        ],
      },
    })
  })

  it('4 a 10 botões: vira lista com linhas cortadas em 24 e botão "Ver opções"', () => {
    const list = buttons(4, 'Uma opção com título bem longo')
    const { body, summary } = buildMetaPayload(TO, { type: 'interactive_buttons', body: 'Escolha', buttons: list, header: { type: 'image', link: 'https://s3/i.png' } })
    const interactive = body.interactive as { type: string; header?: unknown; action: { button: string; sections: Array<{ rows: Array<{ id: string; title: string }> }> } }
    expect(interactive.type).toBe('list')
    expect(interactive.header).toBeUndefined()
    expect(interactive.action.button).toBe('Ver opções')
    expect(interactive.action.sections[0].rows).toHaveLength(4)
    expect(interactive.action.sections[0].rows[0]).toEqual({ id: 'b1', title: 'Uma opção com título ...' })
    expect(summary.itemCount).toBe(4)

    const custom = buildMetaPayload(TO, { type: 'interactive_buttons', body: 'x', buttons: buttons(10), listButtonLabel: 'Escolher' })
    expect((custom.body.interactive as { action: { button: string } }).action.button).toBe('Escolher')
  })

  it('11 ou mais botões: texto numerado', () => {
    const { body, messageType } = buildMetaPayload(TO, { type: 'interactive_buttons', body: 'Escolha', buttons: buttons(11) })
    expect(messageType).toBe('text')
    const text = (body.text as { body: string }).body
    expect(text.startsWith('Escolha\n\n1. Opção 1\n2. Opção 2')).toBe(true)
    expect(text.endsWith('11. Opção 11')).toBe(true)
  })

  it('lista interativa com seções, linhas e descrição opcional', () => {
    const { body, summary } = buildMetaPayload(TO, {
      type: 'interactive_list',
      body: 'Menu',
      buttonText: 'Abrir',
      header: { type: 'text', text: 'Título' },
      sections: [{ title: 'S1', rows: [{ id: 'r1', title: 'Linha', description: 'Desc' }] }, { rows: [{ id: 'r2', title: 'Outra' }] }],
    })
    expect(body.interactive).toEqual({
      type: 'list',
      header: { type: 'text', text: 'Título' },
      body: { text: 'Menu' },
      action: { button: 'Abrir', sections: [{ title: 'S1', rows: [{ id: 'r1', title: 'Linha', description: 'Desc' }] }, { rows: [{ id: 'r2', title: 'Outra' }] }] },
    })
    expect(summary.itemCount).toBe(2)
  })

  it('botão de link (cta_url) com cabeçalho de vídeo', () => {
    const { body } = buildMetaPayload(TO, { type: 'interactive_cta_url', body: 'Acesse', buttonText: 'Abrir', url: 'https://x.com', header: { type: 'video', link: 'https://s3/v.mp4' } })
    expect(body.interactive).toEqual({
      type: 'cta_url',
      header: { type: 'video', video: { link: 'https://s3/v.mp4' } },
      body: { text: 'Acesse' },
      action: { name: 'cta_url', parameters: { display_text: 'Abrir', url: 'https://x.com' } },
    })
  })

  it('pedido de localização e localização', () => {
    expect(buildMetaPayload(TO, { type: 'location_request', body: 'Onde?' }).body.interactive).toEqual({ type: 'location_request_message', body: { text: 'Onde?' }, action: { name: 'send_location' } })
    const location = buildMetaPayload(TO, { type: 'location', latitude: -25.4, longitude: -49.2, name: 'Loja' })
    expect(location.body.location).toEqual({ latitude: -25.4, longitude: -49.2, name: 'Loja' })
  })

  it('contatos no formato da Meta', () => {
    const { body } = buildMetaPayload(TO, {
      type: 'contacts',
      contacts: [{ name: { formattedName: 'Ana Souza', firstName: 'Ana' }, phones: [{ phone: '+5541999', type: 'CELL', waId: '5541999' }], addresses: [{ city: 'Curitiba', countryCode: 'BR' }], organization: { company: 'Acme' } }],
    })
    expect(body.contacts).toEqual([
      {
        name: { formatted_name: 'Ana Souza', first_name: 'Ana' },
        phones: [{ phone: '+5541999', type: 'CELL', wa_id: '5541999' }],
        addresses: [{ city: 'Curitiba', country_code: 'BR' }],
        org: { company: 'Acme' },
      },
    ])
  })

  it('reação nunca leva context', () => {
    const { body } = buildMetaPayload(TO, { type: 'reaction', targetMessageId: 'wamid.T', emoji: '👍' })
    expect(body.reaction).toEqual({ message_id: 'wamid.T', emoji: '👍' })
    expect(body.context).toBeUndefined()
  })
})

describe('mediaLinksOf', () => {
  it('lista as mídias da instrução (corpo, cabeçalho de template ou de interativo)', () => {
    expect(mediaLinksOf({ type: 'media', mediaType: 'other', mimeType: 'x', referenceUrl: 'https://a' })).toEqual([{ link: 'https://a', kind: 'document' }])
    expect(mediaLinksOf({ type: 'template', templateName: 't', parameters: {}, headerMedia: { type: 'image', link: 'https://h' } })).toEqual([{ link: 'https://h', kind: 'image' }])
    expect(mediaLinksOf({ type: 'interactive_buttons', body: 'b', buttons: [], header: { type: 'video', link: 'https://v' } })).toEqual([{ link: 'https://v', kind: 'video' }])
    expect(mediaLinksOf({ type: 'interactive_buttons', body: 'b', buttons: [], header: { type: 'text', text: 'oi' } })).toEqual([])
    expect(mediaLinksOf({ type: 'text', text: 'oi' })).toEqual([])
  })
})
