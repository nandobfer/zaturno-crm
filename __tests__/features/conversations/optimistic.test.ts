import { describe, expect, it } from 'vitest'
import { inputFromMessage, optimisticContent } from '@/features/conversations/utils/optimistic'
import { applyOwnReaction } from '@/features/conversations/hooks/useReactToMessage'
import { sendMessageSchema, type SendMessageInput } from '@/features/conversations/schemas'

describe('balão otimista e reenvio local', () => {
  it('ida e volta: o pedido reconstruído do balão é o mesmo (localização, lista, link)', () => {
    const inputs: SendMessageInput[] = [
      { tipo: 'location', latitude: -25.4, longitude: -49.2, nome: 'Filial', endereco: 'Rua X' },
      { tipo: 'interactive_list', texto: 'Escolha', botaoLista: 'Ver', secoes: [{ titulo: undefined, opcoes: [{ id: 'a', titulo: 'A', descricao: undefined }] }], cabecalho: undefined, rodape: undefined },
      { tipo: 'interactive_cta_url', texto: 'Veja', botaoTexto: 'Abrir', url: 'https://x.com', cabecalho: undefined, rodape: undefined },
    ]
    for (const input of inputs) {
      const rebuilt = inputFromMessage(optimisticContent(input))
      expect(sendMessageSchema.parse(rebuilt)).toEqual(sendMessageSchema.parse(input))
    }
  })

  it('anexo sem storageKey (upload não concluído) não é reenviado pelo caminho de texto', () => {
    const pending = optimisticContent({ tipo: 'media', storageKey: '', mediaType: 'image', mimeType: 'image/png', fileName: 'a.png', fileSize: 10, legenda: undefined })
    expect(inputFromMessage(pending)).toBeNull()
    const uploaded = optimisticContent({ tipo: 'media', storageKey: 'companies/A/conversations/C/a.png', mediaType: 'image', mimeType: 'image/png', fileName: 'a.png', fileSize: 10, legenda: 'oi' })
    expect(inputFromMessage(uploaded, 'm1')).toMatchObject({ tipo: 'media', storageKey: 'companies/A/conversations/C/a.png', legenda: 'oi', responderA: 'm1' })
  })

  it('reação própria: troca o emoji e string vazia remove, sem mexer nas dos outros', () => {
    const others = [{ autor: 'cliente' as const, userId: null, autorNome: null, emoji: '😂' }]
    const withMine = applyOwnReaction(others, 'u1', '👍')
    expect(withMine).toHaveLength(2)
    expect(applyOwnReaction(withMine, 'u1', '❤️').filter((r) => r.userId === 'u1').map((r) => r.emoji)).toEqual(['❤️'])
    expect(applyOwnReaction(withMine, 'u1', '')).toEqual(others)
  })

  it('schema: lista com mais de 10 opções ou seções sem título é recusada', () => {
    const rows = Array.from({ length: 11 }, (_, i) => ({ id: String(i), titulo: `Op ${i}` }))
    expect(sendMessageSchema.safeParse({ tipo: 'interactive_list', texto: 'x', botaoLista: 'Ver', secoes: [{ opcoes: rows }] }).success).toBe(false)
    expect(sendMessageSchema.safeParse({ tipo: 'interactive_list', texto: 'x', botaoLista: 'Ver', secoes: [{ opcoes: [rows[0]] }, { opcoes: [rows[1]] }] }).success).toBe(false)
    expect(sendMessageSchema.safeParse({ tipo: 'interactive_list', texto: 'x', botaoLista: 'Ver', secoes: [{ titulo: 'A', opcoes: [rows[0]] }, { titulo: 'B', opcoes: [rows[1]] }] }).success).toBe(true)
  })
})
