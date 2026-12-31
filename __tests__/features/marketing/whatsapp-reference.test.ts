import { describe, expect, it } from 'vitest'
import { REFERENCE, SAMPLE_REFERENCE } from '@/features/marketing/sites/constants'
import { buttonStatus } from '@/features/marketing/sites/services/whatsapp-diagnostics'
import { composeMessage, whatsappLink } from '@/features/marketing/sites/utils/whatsapp-link'
import { codeFromDigest, extractReferences, isReferenceCode } from '@/features/marketing/sites/utils/whatsapp-reference'
import { siteStatus } from '@/features/marketing/sites/utils/status'
import { normalizeInbound } from '@/features/whatsapp/inbound/normalizer'
import { normalizeWebInbound } from '@/features/whatsapp/inbound/web-normalizer'
import { parseEvolutionMessage } from '@/features/whatsapp/evolution/message'

const CODE = SAMPLE_REFERENCE
const OTHER = 'B8N3P0QY5R'
const base = { id: 'wamid.1', from: '5541999999999', timestamp: '1749416383' }

describe('reconhecimento da referência', () => {
  it('tira a linha da referência e preserva o texto da pessoa', () => {
    expect(extractReferences(`Olá!\nQuero um orçamento.\n\nRef: ZT-${CODE}`)).toEqual({ texto: 'Olá!\nQuero um orçamento.', codigos: [CODE] })
    expect(extractReferences(`Ref: ZT-${CODE}\nMeu nome é Ana`)).toEqual({ texto: 'Meu nome é Ana', codigos: [CODE] })
  })

  it.each([
    ['minúsculas', 'Ref: ZT-a7k2m9px4q'],
    ['um caractere a menos', 'Ref: ZT-A7K2M9PX4'],
    ['um caractere a mais', `Ref: ZT-${CODE}Z`],
    ['caractere fora do alfabeto', 'Ref: ZT-A7K2M9PXIO'],
    ['só números', 'Ref: ZT-1234567890'],
    ['referência comercial com o mesmo desenho', `Ref: ${CODE}`],
    ['referência comercial no começo da frase', `Ref: ${CODE} do meu pedido`],
    ['texto na mesma linha', `Ref: ZT-${CODE} do meu pedido`],
    ['só letras', 'Ref: ZT-ABCDEFGHJK'],
    ['no meio da frase', `minha Ref: ZT-${CODE}`],
    ['sem o prefixo', CODE],
  ])('não corrige nem adivinha: %s', (_caso, texto) => {
    expect(extractReferences(texto)).toEqual({ texto, codigos: [] })
  })

  it('duas referências diferentes são devolvidas; a mesma repetida conta uma vez', () => {
    expect(extractReferences(`Ref: ZT-${CODE}\nRef: ZT-${OTHER}`).codigos).toEqual([CODE, OTHER])
    expect(extractReferences(`Ref: ZT-${CODE}\nRef: ZT-${CODE}`).codigos).toEqual([CODE])
  })

  it('o código gerado sempre tem letra e número, no alfabeto sem ambíguos', () => {
    let valid = 0
    for (let i = 0; i < 300; i++) {
      const code = codeFromDigest(Uint8Array.from({ length: 32 }, (_, at) => (i * 31 + at * 97 + i * at) % 256))
      if (!code) continue
      valid++
      expect(code).toHaveLength(REFERENCE.tamanho)
      expect(isReferenceCode(code)).toBe(true)
    }
    expect(valid).toBeGreaterThan(200)
    expect(codeFromDigest(new Uint8Array(32))).toBeNull()
  })
})

describe('mensagem do botão', () => {
  it('acrescenta a referência ao texto, sem repetir a que já existe', () => {
    expect(composeMessage('Olá!', CODE)).toBe(`Olá!\n\nRef: ZT-${CODE}`)
    expect(composeMessage('  ', CODE)).toBe(`Ref: ZT-${CODE}`)
    expect(composeMessage(`Olá!\n\nRef: ZT-${OTHER}`, CODE)).toBe(`Olá!\n\nRef: ZT-${OTHER}`)
    expect(whatsappLink('5545999887766', 'Olá & até')).toBe('https://wa.me/5545999887766?text=Ol%C3%A1%20%26%20at%C3%A9')
  })
})

describe('mensagem recebida', () => {
  it('conversa e descadastro só veem o texto da pessoa', () => {
    const result = normalizeInbound({ ...base, type: 'text', text: { body: `PARAR\n\nRef: ZT-${CODE}` } })
    expect(result).toMatchObject({ conteudo: { texto: 'PARAR' }, optOutText: 'PARAR', referencias: [CODE] })
  })

  it('mensagem só com a referência ganha um texto neutro, que não conta como resposta da pessoa', () => {
    const result = normalizeInbound({ ...base, type: 'text', text: { body: `Ref: ZT-${CODE}` } })
    expect(result).toMatchObject({ conteudo: { texto: 'Contato pelo site' }, optOutText: null, referencias: [CODE] })
  })

  it('legenda de mídia também é limpa, no texto e no arquivo', () => {
    const result = normalizeInbound({ ...base, type: 'image', image: { id: 'M1', mime_type: 'image/jpeg', caption: `Foto\nRef: ZT-${CODE}` } })
    expect(result.conteudo).toMatchObject({ texto: 'Foto', midia: { caption: 'Foto', referenceHandle: 'M1' } })
    expect(JSON.stringify(result.conteudo)).not.toContain(CODE)
  })

  // O histórico importado e os ecos passam pelos mesmos dois normalizadores.
  it('referência comercial continua no texto nos dois canais', () => {
    const texto = `Ref: ${CODE} do meu pedido\nRef: ${OTHER}`
    const meta = normalizeInbound({ ...base, type: 'text', text: { body: texto } })
    expect(meta).toMatchObject({ conteudo: { texto }, optOutText: texto })
    expect(meta).not.toHaveProperty('referencias')
    for (const fromMe of [false, true]) {
      const web = normalizeWebInbound(parseEvolutionMessage({ key: { id: 'W1', remoteJid: '5541999999999@s.whatsapp.net', fromMe }, message: { conversation: texto }, messageTimestamp: 1_764_000_000 } as never))
      expect(web?.conteudo.texto).toBe(texto)
      expect(web).not.toHaveProperty('referencias')
    }
  })

  it('mensagem comum não muda', () => {
    expect(normalizeInbound({ ...base, type: 'text', text: { body: 'Olá' } })).not.toHaveProperty('referencias')
  })
})

describe('situação do botão e do site', () => {
  const at = new Date('2026-12-20T12:00:00Z')
  const later = new Date('2026-12-20T13:00:00Z')
  const site = { ativo: true, detectadoEm: at, ultimaComunicacaoEm: at }
  const button = (extra: object = {}) => ({ ativo: true, detectadoEm: at, configuradoEm: at, emitidas: 0, vinculadas: 0, ...extra }) as never
  const destination = (situacao = 'disponivel') => ({ situacao }) as never
  it.each([
    ['pausado', button({ ativo: false }), site, destination()],
    ['pausado', button(), { ...site, ativo: false }, destination()],
    ['destino_indisponivel', button(), site, undefined],
    ['leads_desligados', button(), site, destination('leads_desligados')],
    ['aguardando_instalacao', button(), { ...site, detectadoEm: null }, destination()],
    ['nao_encontrado', button({ detectadoEm: null }), { ...site, ultimaComunicacaoEm: later }, destination()],
    ['pronto', button(), site, destination()],
    ['aguardando_conversa', button({ emitidas: 3 }), site, destination()],
    ['recebendo', button({ emitidas: 3, vinculadas: 1 }), site, destination()],
  ] as const)('%s', (expected, item, state, target) => expect(buttonStatus(item, state, target, true)).toBe(expected))

  it('sem alcance da empresa inteira, a situação não revela o movimento', () => {
    expect(buttonStatus(button({ emitidas: 3, vinculadas: 1 }), site, destination(), false)).toBe('pronto')
  })

  it('site só com botões não fica aguardando formulário', () => {
    const state = { ativo: true, detectadoEm: at, ultimaSubmissaoEm: null, problema: null, pendencias: 0, formularios: [] }
    expect(siteStatus({ ...state, botoes: [{ ativo: true, motivo: null }] }, at)).toBe('whatsapp')
    expect(siteStatus({ ...state, botoes: [{ ativo: true, motivo: 'desconectada' }] }, at)).toBe('atencao')
    expect(siteStatus({ ...state, botoes: [{ ativo: false, motivo: 'desconectada' }] }, at)).toBe('script_detectado')
  })
})
