import { Types } from 'mongoose'
import { describe, expect, it } from 'vitest'
import { mappedWebEvent, servesSite, webModeFor } from '@/features/marketing/conversions/destinations/meta-web/mapping'
import { buildWebEvent } from '@/features/marketing/conversions/destinations/meta-web/payload'

/** Evento enviado e vigência do mapeamento da Meta Ads (ZC-99). */

const ocorridaEm = new Date('2026-12-30T15:00:00.900Z')
const correspondencia = { em: ['hash-email'] as [string], fbp: 'fb.1.1767182400000.1', client_user_agent: 'Mozilla/5.0' }
const envelope = (acontecimento: string, canalConversao: string | null, valor: unknown = null) =>
  ({ evento: { acontecimento, definicoes: [], referencia: null }, momento: { ocorridaEm, fuso: 'America/Sao_Paulo' }, valor, origem: { interacaoId: null, caminhoRegistro: 'card', canalConversao } }) as never
const target = (eventoMeta: string) => ({ eventoMeta, eventId: 'envio-1', pagina: 'https://acme.com.br/contato', correspondencia })

describe('evento da Conversions API', () => {
  it('formulário: identidade do envio, horário do fato, página e navegador', () => {
    expect(buildWebEvent(envelope('submissao_site', 'site'), target('Lead'))).toEqual({
      event_name: 'Lead',
      event_time: 1798642800,
      event_id: 'envio-1',
      action_source: 'website',
      event_source_url: 'https://acme.com.br/contato',
      user_data: correspondencia,
    })
  })

  it('venda fora do site: valor aceito, sem página, navegador nem cookies', () => {
    expect(buildWebEvent(envelope('venda', 'loja', { total: 199.999, moeda: 'BRL' }), target('Purchase'))).toEqual({
      event_name: 'Purchase',
      event_time: 1798642800,
      event_id: 'envio-1',
      action_source: 'physical_store',
      user_data: { em: ['hash-email'] },
      custom_data: { value: 200, currency: 'BRL' },
    })
  })

  it('recusa canal sem comprovação ou de mensagem, compra incompatível e falta de dados', () => {
    expect(() => buildWebEvent(envelope('venda', null, { total: 1, moeda: 'BRL' }), target('Purchase'))).toThrow('canal')
    expect(() => buildWebEvent(envelope('venda', 'whatsapp', { total: 1, moeda: 'BRL' }), target('Purchase'))).toThrow('canal')
    expect(() => buildWebEvent(envelope('criacao_lead', 'loja'), target('Purchase'))).toThrow('incompatível')
    expect(() => buildWebEvent(envelope('venda', 'loja', { total: 0, moeda: 'BRL' }), target('Purchase'))).toThrow('valor')
    expect(() => buildWebEvent(envelope('submissao_site', 'site'), { ...target('Lead'), pagina: null })).toThrow('página')
    expect(() => buildWebEvent(envelope('criacao_lead', 'loja'), { ...target('Lead'), correspondencia: { client_user_agent: 'x' } })).toThrow('correspondência')
  })
})

describe('vigência', () => {
  const definitionId = new Types.ObjectId()
  const fact = { acontecimento: 'submissao_site' as const, eventos: [{ definitionId, versao: 1, nome: 'x' }], ocorridaEm }
  const mapping = (desde: string, ate: string | null, eventoMeta = 'Lead') => ({ eventoMeta, definitionId, desde: new Date(desde), ate: ate ? new Date(ate) : null })

  it('usa o nome que valia no instante do fato', () => {
    const mapeamentos = [mapping('2026-12-01T00:00:00Z', '2026-12-31T00:00:00Z'), mapping('2026-12-31T00:00:00Z', null, 'Contact')]
    expect(mappedWebEvent({ mapeamentos }, fact)).toBe('Lead')
    expect(mappedWebEvent({ mapeamentos: [mapeamentos[1]!] }, fact)).toBeNull()
  })

  it('só transmite fatos posteriores à ativação, e só do site do vínculo', () => {
    expect(webModeFor({ modo: 'transmissao', ativadaEm: new Date('2026-12-31T00:00:00Z') }, ocorridaEm)).toBeNull()
    expect(webModeFor({ modo: 'transmissao', ativadaEm: new Date('2026-12-30T00:00:00Z') }, ocorridaEm)).toBe('transmissao')
    expect(webModeFor({ modo: 'pausado', ativadaEm: null }, ocorridaEm)).toBeNull()
    expect(webModeFor({ modo: 'revogado', ativadaEm: null }, ocorridaEm)).toBeNull()
    const siteId = new Types.ObjectId()
    expect(servesSite({ siteIds: [siteId] }, String(siteId))).toBe(true)
    expect(servesSite({ siteIds: [] }, siteId)).toBe(false)
    expect(servesSite({ siteIds: [] }, null)).toBe(true)
  })
})
