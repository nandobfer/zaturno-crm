import { describe, expect, it } from 'vitest'
import { validateMediaFile, resolveMime, MEDIA_RULES } from '@/features/conversations/utils/media-rules'
import { draftsFromFiles } from '@/features/conversations/utils/attachments'
import { parseCoordinates } from '@/lib/geo/maps-link'
import { messagePreviewText, previewKind, reactionPreviewText } from '@/features/conversations/utils/message-text'
import { isConversationMediaKey } from '@/lib/storage/keys'

const MB = 1024 * 1024
const file = (name: string, type: string, size = 1024) => new File([new Uint8Array(size)], name, { type })

describe('regras de arquivo do WhatsApp', () => {
  it('aceita foto JPG/PNG, vídeo MP4, áudio OGG e documento PDF dentro dos limites', () => {
    expect(validateMediaFile({ mimeType: 'image/jpeg', fileName: 'a.jpg', size: MB })).toMatchObject({ ok: true, mediaType: 'image' })
    expect(validateMediaFile({ mimeType: 'video/mp4', fileName: 'v.mp4', size: MB })).toMatchObject({ ok: true, mediaType: 'video' })
    expect(validateMediaFile({ mimeType: 'audio/ogg; codecs=opus', fileName: 'voz.ogg', size: MB })).toMatchObject({ ok: true, mediaType: 'audio', mimeType: 'audio/ogg' })
    expect(validateMediaFile({ mimeType: 'application/pdf', fileName: 'p.pdf', size: 50 * MB }, 'document')).toMatchObject({ ok: true, mediaType: 'document' })
  })

  it('recusa HEIC/GIF e WEBP como foto, com mensagem pt-BR (WEBP só como figurinha)', () => {
    const heic = validateMediaFile({ mimeType: 'image/heic', fileName: 'x.heic', size: MB })
    expect(heic).toMatchObject({ ok: false })
    expect(!heic.ok && heic.message).toContain('JPG ou PNG')
    expect(validateMediaFile({ mimeType: 'image/webp', fileName: 'f.webp', size: 50_000 }).ok).toBe(false)
    expect(validateMediaFile({ mimeType: 'image/webp', fileName: 'f.webp', size: 50_000 }, 'sticker')).toMatchObject({ ok: true, mediaType: 'sticker' })
  })

  it('limites por tipo: foto acima de 5 MB e figurinha acima de 500 KB são recusadas', () => {
    const big = validateMediaFile({ mimeType: 'image/png', fileName: 'grande.png', size: MEDIA_RULES.image.maxBytes + 1 })
    expect(!big.ok && big.message).toContain('5,0 MB')
    expect(validateMediaFile({ mimeType: 'image/webp', fileName: 's.webp', size: 600 * 1024 }, 'sticker').ok).toBe(false)
    expect(validateMediaFile({ mimeType: 'image/png', fileName: 'vazio.png', size: 0 }).ok).toBe(false)
  })

  it('sem tipo do navegador (CSV/Office), deduz pela extensão', () => {
    expect(resolveMime('', 'planilha.csv')).toBe('text/csv')
    expect(resolveMime('application/octet-stream', 'proposta.docx')).toContain('wordprocessingml')
    expect(validateMediaFile({ mimeType: '', fileName: 'planilha.xlsx', size: 1000 }, 'document')).toMatchObject({ ok: true, mediaType: 'document' })
  })

  it('rascunhos: arquivo soltado que não é mídia vira documento; limite de 10 por envio', () => {
    const { drafts } = draftsFromFiles([file('a.jpg', 'image/jpeg'), file('b.pdf', 'application/pdf')])
    expect(drafts.map((d) => d.mediaType)).toEqual(['image', 'document'])
    const many = draftsFromFiles(Array.from({ length: 12 }, (_, i) => file(`${i}.png`, 'image/png')), 'media', 0)
    expect(many.drafts).toHaveLength(10)
    expect(many.errors[0]).toContain('10')
    const withInvalid = draftsFromFiles([file('x.heic', 'image/heic')])
    expect(withInvalid.drafts).toHaveLength(0)
    expect(withInvalid.errors).toHaveLength(1)
  })

  it('chave de arquivo só vale para a conversa da própria empresa', () => {
    expect(isConversationMediaKey('companies/A/conversations/C/x.png', 'A', 'C')).toBe(true)
    expect(isConversationMediaKey('companies/B/conversations/C/x.png', 'A', 'C')).toBe(false)
    expect(isConversationMediaKey('companies/A/conversations/C/../../B/x.png', 'A', 'C')).toBe(false)
  })
})

describe('coordenadas coladas', () => {
  it('lê link do Google Maps (@lat,lng, !3d!4d, ?q=), geo: e o par digitado', () => {
    expect(parseCoordinates('https://www.google.com/maps/place/X/@-25.4284,-49.2733,17z')).toEqual({ latitude: -25.4284, longitude: -49.2733 })
    expect(parseCoordinates('https://www.google.com/maps/place/X/data=!3d-23.55!4d-46.63')).toEqual({ latitude: -23.55, longitude: -46.63 })
    expect(parseCoordinates('https://maps.google.com/?q=-22.9,-43.2')).toEqual({ latitude: -22.9, longitude: -43.2 })
    expect(parseCoordinates('geo:-15.79,-47.88')).toEqual({ latitude: -15.79, longitude: -47.88 })
    expect(parseCoordinates(' -25.4, -49.2 ')).toEqual({ latitude: -25.4, longitude: -49.2 })
  })

  it('link encurtado ou fora da faixa não vira coordenada', () => {
    expect(parseCoordinates('https://maps.app.goo.gl/abc123')).toBeNull()
    expect(parseCoordinates('95, 10')).toBeNull()
    expect(parseCoordinates('')).toBeNull()
  })
})

describe('prévias no padrão do WhatsApp', () => {
  it('rótulos por tipo', () => {
    expect(messagePreviewText('media', { midia: { mediaType: 'image' } })).toBe('Foto')
    expect(messagePreviewText('media', { midia: { mediaType: 'document', fileName: 'proposta.pdf' } })).toBe('proposta.pdf')
    expect(messagePreviewText('media', { midia: { mediaType: 'audio', voz: true, duracaoSegundos: 12 } })).toBe('Mensagem de voz (0:12)')
    expect(messagePreviewText('media', { midia: { mediaType: 'image', caption: 'Olha isso' } })).toBe('Olha isso')
    expect(messagePreviewText('location', { localizacao: { latitude: 1, longitude: 2, name: 'Filial Centro' } })).toBe('Localização: Filial Centro')
    expect(messagePreviewText('contacts', { contatos: [{ nome: 'João', telefones: [] }] })).toBe('Contato: João')
    expect(messagePreviewText('sticker', {})).toBe('Figurinha')
    expect(messagePreviewText('unsupported', {})).toBe('Mensagem não suportada')
  })

  it('ícone da lista distingue foto, vídeo e voz; reação vira “Reagiu … a”', () => {
    expect(previewKind('media', { midia: { mediaType: 'video' } })).toBe('media:video')
    expect(previewKind('media', { midia: { mediaType: 'audio', voz: true } })).toBe('media:voice')
    expect(previewKind('location', {})).toBe('location')
    expect(reactionPreviewText('👍', 'Bom dia', false)).toBe('Reagiu 👍 a: “Bom dia”')
    expect(reactionPreviewText('❤️', 'x', true)).toContain('Você reagiu')
  })

  it('áudio transcrito mostra o começo da fala (ícone do microfone na lista); sem transcrição pronta, continua "Áudio"', () => {
    const transcrito = { midia: { mediaType: 'audio', voz: true, transcricao: { status: 'pronta' as const, texto: 'Quero dois pneus', tentativas: 1, origem: 'automatica' as const } } }
    expect(messagePreviewText('media', transcrito)).toBe('Quero dois pneus')
    expect(previewKind('media', transcrito)).toBe('media:voice')
    expect(messagePreviewText('media', { midia: { mediaType: 'audio', transcricao: { status: 'processando', tentativas: 0, origem: 'automatica' } } })).toBe('Áudio')
    expect(messagePreviewText('media', { midia: { mediaType: 'audio', transcricao: { status: 'falha', tentativas: 2, origem: 'automatica' } } })).toBe('Áudio')
  })
})
