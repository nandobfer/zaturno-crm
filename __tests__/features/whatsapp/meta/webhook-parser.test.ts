import { describe, expect, it } from 'vitest'
import { parseMetaWebhook } from '@/features/whatsapp/meta/webhook-parser'

const change = (field: string, value: unknown) => ({ object: 'whatsapp_business_account', entry: [{ id: 'W1', changes: [{ field, value }] }] })

describe('parseMetaWebhook', () => {
  it('mensagem recebida com o nome do perfil e status com o erro da Meta', () => {
    const parsed = parseMetaWebhook(
      change('messages', {
        metadata: { display_phone_number: '554140000000', phone_number_id: 'P1' },
        contacts: [{ wa_id: '5541999', profile: { name: 'Ana' } }],
        messages: [{ id: 'wamid.IN', from: '5541999', type: 'text', text: { body: 'Olá' } }],
        statuses: [{ id: 'wamid.OUT', status: 'failed', timestamp: '1749416390', recipient_id: '5541999', errors: [{ code: 131047, title: 'Re-engagement', error_data: { details: 'Janela fechada' } }] }],
      }),
    )
    expect(parsed.messages).toEqual([{ wabaId: 'W1', phoneNumberId: 'P1', displayPhoneNumber: '554140000000', profileName: 'Ana', message: expect.objectContaining({ id: 'wamid.IN' }) }])
    expect(parsed.statuses).toEqual([
      { wabaId: 'W1', phoneNumberId: 'P1', id: 'wamid.OUT', status: 'failed', timestamp: new Date(1749416390 * 1000), recipientId: '5541999', errors: [{ code: 131047, title: 'Re-engagement', details: 'Janela fechada' }], pricing: null },
    ])
  })

  it('ZC-37: status com pricing traz a categoria e se é cobrável', () => {
    const parsed = parseMetaWebhook(change('messages', {
      metadata: { phone_number_id: 'P1' },
      statuses: [{ id: 'wamid.X', status: 'delivered', timestamp: '1749416390', pricing: { billable: true, category: 'marketing', pricing_model: 'PMP', type: 'regular' } }],
    }))
    expect(parsed.statuses[0]!.pricing).toEqual({ billable: true, category: 'marketing', pricingModel: 'PMP', type: 'regular' })
  })

  it('eventos de template (status com motivo legível, qualidade, categoria) e de conta', () => {
    expect(parseMetaWebhook(change('message_template_status_update', { message_template_id: 99, event: 'REJECTED', reason: 'INVALID_FORMAT', other_info: { description: 'Variável no fim' } })).templates).toEqual([
      { wabaId: 'W1', templateId: '99', kind: 'status', status: 'REJECTED', reason: 'INVALID_FORMAT: Variável no fim' },
    ])
    expect(parseMetaWebhook(change('message_template_quality_update', { message_template_id: '7', new_quality_score: 'RED' })).templates[0]).toMatchObject({ kind: 'quality', qualityScore: 'RED' })
    expect(parseMetaWebhook(change('template_category_update', { message_template_id: '7', new_category: 'UTILITY' })).templates[0]).toMatchObject({ kind: 'category', category: 'UTILITY' })
    expect(parseMetaWebhook(change('phone_number_quality_update', { event: 'FLAGGED' })).accounts).toEqual([{ wabaId: 'W1', field: 'phone_number_quality_update', value: { event: 'FLAGGED' } }])
  })

  it('ZC-51: eco de coexistência (smb_message_echoes) traz o cliente em `to`; eco malformado e `history` são ignorados', () => {
    const parsed = parseMetaWebhook(change('smb_message_echoes', {
      metadata: { display_phone_number: '554140000000', phone_number_id: 'P1' },
      message_echoes: [
        { id: 'wamid.ECHO', from: '554140000000', to: '5541999', timestamp: '1749416390', type: 'text', text: { body: 'Oi, aqui é a Ana' } },
        { from: '554140000000', to: '5541999', type: 'text' },
        { id: 'wamid.SEM_TO', from: '554140000000', type: 'text' },
      ],
    }))
    expect(parsed.echoes).toEqual([{ wabaId: 'W1', phoneNumberId: 'P1', to: '5541999', message: expect.objectContaining({ id: 'wamid.ECHO', text: { body: 'Oi, aqui é a Ana' } }) }])
    expect(parsed.messages).toEqual([])
    expect(parseMetaWebhook(change('smb_message_echoes', { metadata: {}, message_echoes: [{ id: 'x', to: '1' }] })).echoes).toEqual([])
    expect(parseMetaWebhook(change('history', { metadata: { phone_number_id: 'P1' }, history: [{ threads: [] }] }))).toEqual({ messages: [], statuses: [], echoes: [], templates: [], accounts: [] })
  })

  it('itens malformados são ignorados sem lançar (sem id/from, sem phone_number_id, sem template, corpo estranho)', () => {
    const parsed = parseMetaWebhook({
      entry: [
        null,
        { id: 'W1', changes: [null, { field: 'messages', value: { metadata: {}, messages: [{ id: 'x', from: '1' }] } }, { field: 'messages', value: { metadata: { phone_number_id: 'P1' }, messages: [{ type: 'text' }], statuses: [{ id: 'y' }] } }] },
        { id: 'W1', changes: [{ field: 'message_template_status_update', value: {} }, { field: 'desconhecido', value: {} }] },
      ],
    })
    expect(parsed).toEqual({ messages: [], statuses: [], echoes: [], templates: [], accounts: [] })
    expect(parseMetaWebhook('texto')).toEqual({ messages: [], statuses: [], echoes: [], templates: [], accounts: [] })
  })
})
