import { describe, expect, it } from 'vitest'
import { connectionStateOf, instanceTitle, jidNumber, normalizeJid, numberToJid, WHATSAPP_WEB_INSTANCE_SETTINGS, DEFAULT_PHONE_REPLY_MODE, DEFAULT_PHONE_REPLY_MINUTES } from '@/features/whatsapp/evolution/constants'
import { parseEvolutionMessage } from '@/features/whatsapp/evolution/message'
import { normalizeEventName, qrOf, statusUpdatesOf, messagesOf } from '@/features/whatsapp/evolution/webhook-parse'
import { interactiveAsText } from '@/features/whatsapp/evolution/send'
import { formatPhoneNumber, samePhone } from '@/features/whatsapp/evolution/phone'
import { normalizeWebInbound } from '@/features/whatsapp/inbound/web-normalizer'
import { evaluateComposer } from '@/features/conversations/utils/composer-guards'
import { evaluateStartContact, WEB_START_REASON } from '@/features/conversations/utils/start-conversation-rules'
import { instanceLimitReached, instanceUsageText } from '@/features/settings/components/whatsapp/web/instance-usage'
import { maxReachableStep, qrSecondsLeft, stepForState } from '@/features/settings/components/whatsapp/web/wizard/wizard-steps'
import { pickerSuffix } from '@/features/whatsapp/numbers/components/WhatsAppNumberPicker'
import type { EvolutionMessage } from '@/features/whatsapp/evolution/evolution-dto'

/** WhatsApp Web (ZC-47): leitura dos eventos da Evolution, normalização para o Atendimento e regras puras das telas. */

const msg = (over: Partial<EvolutionMessage> & { message?: Record<string, unknown> }): EvolutionMessage =>
  ({ key: { id: 'M1', remoteJid: '5531999990000@s.whatsapp.net', fromMe: false }, messageTimestamp: 1_764_000_000, pushName: 'Ana', ...over }) as EvolutionMessage

describe('JID, estado e nomes', () => {
  it('estado da Evolution → estado da tela; JID ↔ número; título da instância', () => {
    expect([connectionStateOf('open'), connectionStateOf('connecting'), connectionStateOf('close'), connectionStateOf('refused'), connectionStateOf(null)]).toEqual(['connected', 'waiting', 'disconnected', 'disconnected', 'disconnected'])
    expect(jidNumber('5531999990000:12@s.whatsapp.net')).toBe('5531999990000')
    expect(numberToJid('+55 (31) 99999-0000')).toBe('5531999990000@s.whatsapp.net')
    expect(normalizeJid('5531999990000:3@s.whatsapp.net')).toBe('5531999990000@s.whatsapp.net')
    expect(instanceTitle({ rotulo: ' ', profileName: 'Loja', numero: '55' })).toBe('Loja')
    expect(instanceTitle({ rotulo: null, profileName: null, numero: null })).toBe('WhatsApp Web')
    expect(formatPhoneNumber('5531999990000')).toBe('+55 (31) 9 9999-0000')
    expect(samePhone('5531999990000', '553199990000')).toBe(true)
  })

  it('configuração fixa de toda instância: rejeita chamadas, ignora grupos, histórico completo e sem ler sozinho', () => {
    expect(WHATSAPP_WEB_INSTANCE_SETTINGS).toEqual({ rejectCall: true, msgCall: '', groupsIgnore: true, alwaysOnline: false, readStatus: false, syncFullHistory: true, readMessages: false })
  })

  it('R4: padrão da resposta pelo celular é "Passar ao vendedor", com 30 minutos para a pausa por tempo', () => {
    expect([DEFAULT_PHONE_REPLY_MODE, DEFAULT_PHONE_REPLY_MINUTES]).toEqual(['passar_vendedor', 30])
  })
})

describe('mensagens da Evolution', () => {
  it('texto, áudio de voz, @lid com o número real, reação e contato (vCard)', () => {
    expect(parseEvolutionMessage(msg({ message: { conversation: 'Oi' } }))).toMatchObject({ id: 'M1', text: 'Oi', fromMe: false, isGroup: false, chatJid: '5531999990000@s.whatsapp.net' })
    const audio = parseEvolutionMessage(msg({ messageType: 'audioMessage', message: { audioMessage: { mimetype: 'audio/ogg; codecs=opus', ptt: true } } }))
    expect(audio.media).toEqual({ kind: 'audio', mimetype: 'audio/ogg; codecs=opus', fileName: null, voice: true })
    const lid = parseEvolutionMessage(msg({ key: { id: 'M2', remoteJid: '123@lid', remoteJidAlt: '5531988887777@s.whatsapp.net', fromMe: false }, message: { conversation: 'x' } } as never))
    expect(lid.chatJid).toBe('5531988887777@s.whatsapp.net')
    const reaction = parseEvolutionMessage(msg({ messageType: 'reactionMessage', message: { reactionMessage: { key: { id: 'ALVO' }, text: '👍' } } }))
    expect(reaction.reaction).toEqual({ targetId: 'ALVO', emoji: '👍' })
    const contact = parseEvolutionMessage(msg({ messageType: 'contactMessage', message: { contactMessage: { displayName: 'Bia', vcard: 'BEGIN:VCARD\nTEL;type=CELL;waid=5531977776666:+55 31 97777-6666\nEND:VCARD' } } }))
    expect(contact.contacts).toEqual([{ name: 'Bia', phones: ['5531977776666'] }])
    expect(parseEvolutionMessage(msg({ messageType: 'protocolMessage', message: { protocolMessage: {} } })).ignorable).toBe(true)
  })

  it('normalização: grupos, status e @lid sem número ficam de fora; texto e mídia viram o mesmo formato da Meta', () => {
    expect(normalizeWebInbound(parseEvolutionMessage(msg({ key: { id: 'G', remoteJid: '1203@g.us', fromMe: false }, message: { conversation: 'grupo' } } as never)))).toBeNull()
    expect(normalizeWebInbound(parseEvolutionMessage(msg({ key: { id: 'S', remoteJid: 'status@broadcast', fromMe: false }, message: { conversation: 'status' } } as never)))).toBeNull()
    expect(normalizeWebInbound(parseEvolutionMessage(msg({ key: { id: 'L', remoteJid: '999@lid', fromMe: false }, message: { conversation: 'lid' } } as never)))).toBeNull()
    expect(normalizeWebInbound(parseEvolutionMessage(msg({ message: { conversation: 'quero preço' } })))).toMatchObject({ channelMessageId: 'M1', tipo: 'text', conteudo: { texto: 'quero preço' }, optOutText: 'quero preço' })
    const image = normalizeWebInbound(parseEvolutionMessage(msg({ messageType: 'imageMessage', message: { imageMessage: { mimetype: 'image/png', caption: 'foto' } } })))
    expect(image).toMatchObject({ tipo: 'media', conteudo: { texto: 'foto', midia: { mediaType: 'image', mimeType: 'image/png', caption: 'foto', referenceHandle: 'M1', status: 'pendente' } } })
  })

  it('eventos do webhook: nomes, lista de mensagens, situação (enviada, entregue, lida) e fim do limite de QR', () => {
    expect(['messages.upsert', 'MESSAGES_UPSERT', 'connection-update'].map(normalizeEventName)).toEqual(['MESSAGES_UPSERT', 'MESSAGES_UPSERT', 'CONNECTION_UPDATE'])
    expect(messagesOf({ messages: [msg({ message: { conversation: 'a' } }), { lixo: true }] })).toHaveLength(1)
    expect(statusUpdatesOf([{ keyId: 'A', status: 'SERVER_ACK' }, { key: { id: 'B', fromMe: true }, status: 'DELIVERY_ACK' }, { keyId: 'C', status: 'READ' }, { keyId: 'D', status: 'PLAYED' }, { keyId: 'E', status: 'PENDING' }]).map((item) => [item.messageId, item.status])).toEqual([
      ['A', 'enviada'],
      ['B', 'entregue'],
      ['C', 'lida'],
      ['D', 'lida'],
    ])
    expect(qrOf({ qrcode: { base64: 'data:image/png;base64,xx', code: 'c' } })).toMatchObject({ base64: 'data:image/png;base64,xx', limitReached: false })
    expect(qrOf({ message: 'QR code limit reached' })).toMatchObject({ limitReached: true })
  })

  it('botões e lista saem como texto numerado no WhatsApp Web', () => {
    expect(interactiveAsText({ type: 'interactive_buttons', body: 'Escolha', buttons: [{ id: 'a', title: 'Sim' }, { id: 'b', title: 'Não' }] } as never)).toBe('Escolha\n\n1. Sim\n2. Não')
    expect(interactiveAsText({ type: 'text', text: 'oi' } as never)).toBeNull()
  })
})

describe('regras das telas', () => {
  const base = { currentUserId: 'u1', responsavelId: 'u1', optOut: false, hasConversation: true, janelaExpiraEm: null }

  it('compositor: WhatsApp Web sem janela nem template; desconectada bloqueia; Meta continua com a janela', () => {
    expect(evaluateComposer({ ...base, numero: { ativo: true, removido: false, canal: 'web', conectada: true } })).toEqual({ canSendText: true, canSendTemplate: false, block: null, message: null })
    expect(evaluateComposer({ ...base, numero: { ativo: true, removido: false, canal: 'web', conectada: false } })).toMatchObject({ canSendText: false, block: 'numero_desconectado', message: 'Esta instância de WhatsApp Web está desconectada.' })
    expect(evaluateComposer({ ...base, numero: { ativo: true, removido: true, canal: 'web', conectada: false } }).block).toBe('numero_removido')
    expect(evaluateComposer({ ...base, numero: { ativo: true, removido: false, canal: 'meta', conectada: null } }).block).toBe('janela_expirada')
  })

  it('nova conversa: no WhatsApp Web sem conversa abre direto ("iniciar"), com conversa abre; na Meta continua o template', () => {
    const contact = { celular: '+5531999990000', whatsappValido: true, optOut: false, podeBolsao: true }
    expect(evaluateStartContact({ ...contact, conversa: null, canal: 'web' })).toEqual({ habilitado: true, acao: 'iniciar', motivo: WEB_START_REASON })
    expect(evaluateStartContact({ ...contact, conversa: { id: 'c1', responsavel: 'eu', responsavelNome: null, bolsao: false, janelaExpiraEm: null }, canal: 'web' })).toMatchObject({ acao: 'abrir_conversa' })
    expect(evaluateStartContact({ ...contact, conversa: null, canal: 'meta' })).toMatchObject({ acao: 'template' })
    expect(evaluateStartContact({ ...contact, optOut: true, conversa: null, canal: 'web' })).toMatchObject({ acao: 'bloqueado' })
  })

  it('contador: "N de M instâncias" com limite, só o total sem limite; no teto, criar e reativar são recusados', () => {
    expect(instanceUsageText({ usado: 2, limite: 3 })).toBe('2 de 3 instâncias')
    expect(instanceUsageText({ usado: 1, limite: 1 })).toBe('1 de 1 instância')
    expect(instanceUsageText({ usado: 4, limite: null })).toBe('4 instâncias ativas')
    expect(instanceUsageText({ usado: 1, limite: null })).toBe('1 instância ativa')
    expect(instanceUsageText({ usado: 0, limite: 0 })).toBe('Instâncias de WhatsApp Web indisponíveis no seu plano')
    expect([instanceLimitReached({ usado: 3, limite: 3 }), instanceLimitReached({ usado: 9, limite: null })]).toEqual([true, false])
  })

  it('assistente: a conexão leva à etapa "Conectada"; criada, não volta ao rótulo; contagem do QR', () => {
    expect(stepForState('conectar', 'connected')).toBe('conectada')
    expect(stepForState('modo', 'connected')).toBe('conectada')
    expect(stepForState('rotulo', 'connected')).toBe('rotulo')
    expect(stepForState('conectar', 'waiting')).toBe('conectar')
    expect([maxReachableStep('rotulo', false), maxReachableStep('conectar', true), maxReachableStep('conectada', true)]).toEqual([0, 2, 3])
    expect(qrSecondsLeft('2026-11-25T12:00:40.000Z', Date.parse('2026-11-25T12:00:10.200Z'))).toBe(30)
    expect(qrSecondsLeft('2026-11-25T12:00:40.000Z', Date.parse('2026-11-25T12:01:00.000Z'))).toBe(0)
  })

  it('seletor de número: origem do número e instância desconectada marcada', () => {
    expect(pickerSuffix({ id: 'a', titulo: 'A', displayPhoneNumber: null, canal: 'meta' })).toBe('Meta API')
    expect(pickerSuffix({ id: 'b', titulo: 'B', displayPhoneNumber: null, canal: 'web', conexao: 'conectada' })).toBe('WhatsApp Web')
    expect(pickerSuffix({ id: 'c', titulo: 'C', displayPhoneNumber: null, canal: 'web', conexao: 'desconectada' })).toBe('WhatsApp Web · Desconectada')
    expect(pickerSuffix({ id: 'd', titulo: 'D', displayPhoneNumber: null })).toBe('')
  })
})
