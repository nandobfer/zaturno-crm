import { describe, expect, it } from 'vitest'
import { normalizeInbound } from '@/features/whatsapp/inbound/normalizer'

const base = { id: 'wamid.1', from: '5541999999999', timestamp: '1749416383' }

describe('normalizeInbound', () => {
  it('texto: conteúdo, data de recebimento e texto para o detector de descadastro', () => {
    const result = normalizeInbound({ ...base, type: 'text', text: { body: 'Olá' } })
    expect(result).toEqual({
      channelMessageId: 'wamid.1',
      receivedAt: new Date(1749416383 * 1000),
      tipo: 'text',
      conteudo: { texto: 'Olá' },
      buttonPayload: null,
      optOutText: 'Olá',
      reaction: null,
      referral: null,
    })
  })

  it('citação, encaminhamento e o contexto do anúncio vão para o envelope; clique e links ficam só no referral', () => {
    const result = normalizeInbound({ ...base, type: 'text', text: { body: 'x' }, context: { id: 'wamid.0', forwarded: true }, referral: { headline: 'Promo', source_type: 'ad', source_id: 'ad-1', source_url: 'https://ad', ctwa_clid: 'c1' } })
    expect(result.conteudo).toEqual({ texto: 'x', citacao: { canalMessageId: 'wamid.0' }, encaminhada: true, origemAnuncio: { headline: 'Promo', sourceType: 'ad' } })
    expect(result.referral).toMatchObject({ ctwaClid: 'c1', sourceId: 'ad-1' })
  })

  it('mídia nasce pendente com o id da Meta; áudio ogg é voz; legenda vira texto', () => {
    const image = normalizeInbound({ ...base, type: 'image', image: { id: 'MID1', mime_type: 'image/jpeg', caption: 'Foto', sha256: 'h' } })
    expect(image.tipo).toBe('media')
    expect(image.conteudo).toEqual({ texto: 'Foto', midia: { mediaType: 'image', mimeType: 'image/jpeg', sha256: 'h', caption: 'Foto', referenceHandle: 'MID1', status: 'pendente' } })
    const audio = normalizeInbound({ ...base, type: 'audio', audio: { id: 'MID2', mime_type: 'audio/ogg; codecs=opus' } })
    expect(audio.conteudo.midia).toMatchObject({ mediaType: 'audio', voz: true, status: 'pendente', referenceHandle: 'MID2' })
    const doc = normalizeInbound({ ...base, type: 'document', document: { id: 'MID3', mime_type: 'application/pdf', filename: 'a.pdf' } })
    expect(doc.conteudo.midia).toMatchObject({ mediaType: 'document', fileName: 'a.pdf' })
  })

  it('resposta de botão e de lista interativa: id do botão como payload', () => {
    const button = normalizeInbound({ ...base, type: 'interactive', interactive: { type: 'button_reply', button_reply: { id: 'sim', title: 'Sim' } } })
    expect(button).toMatchObject({ tipo: 'button_reply', conteudo: { texto: 'Sim', botaoId: 'sim' }, buttonPayload: 'sim', optOutText: 'Sim' })
    const list = normalizeInbound({ ...base, type: 'interactive', interactive: { type: 'list_reply', list_reply: { id: 'op2', title: 'Opção 2' } } })
    expect(list).toMatchObject({ tipo: 'button_reply', buttonPayload: 'op2' })
    const template = normalizeInbound({ ...base, type: 'button', button: { payload: 'PARAR', text: 'Parar' } })
    expect(template).toMatchObject({ tipo: 'button_reply', buttonPayload: 'PARAR', optOutText: 'Parar' })
  })

  it('localização com coordenadas; sem coordenadas é não suportada', () => {
    expect(normalizeInbound({ ...base, type: 'location', location: { latitude: -25.4, longitude: -49.2, name: 'Loja' } })).toMatchObject({ tipo: 'location', conteudo: { localizacao: { latitude: -25.4, longitude: -49.2, name: 'Loja' } } })
    expect(normalizeInbound({ ...base, type: 'location', location: {} })).toMatchObject({ tipo: 'unsupported', conteudo: { tipoOriginal: 'location' } })
  })

  it('reação não vira balão: guarda o emoji e a mensagem-alvo', () => {
    const result = normalizeInbound({ ...base, type: 'reaction', reaction: { message_id: 'wamid.OUT', emoji: '❤️' } })
    expect(result.reaction).toEqual({ emoji: '❤️', targetMessageId: 'wamid.OUT' })
    expect(result.optOutText).toBeNull()
  })

  it('tipo desconhecido → não suportado com o tipo original; sem timestamp usa agora', () => {
    const before = Date.now()
    const result = normalizeInbound({ id: 'wamid.2', from: '55', type: 'ephemeral' })
    expect(result).toMatchObject({ tipo: 'unsupported', conteudo: { tipoOriginal: 'ephemeral' } })
    expect(result.receivedAt.getTime()).toBeGreaterThanOrEqual(before)
  })
})
