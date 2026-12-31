import { Types } from 'mongoose'
import { describe, expect, it } from 'vitest'
import { assessWebCase, webStanding, type WebCase } from '@/features/marketing/conversions/destinations/meta-web/eligibility'
import { routeFact } from '@/features/marketing/conversions/destinations/meta-web/mapping'

/** Regras da Meta Ads (ZC-99): site, canal, Pixel e destino de cada fato. */

const now = new Date('2026-12-31T12:00:00Z')
const base: WebCase = {
  modo: 'transmissao',
  acontecimento: 'submissao_site',
  eventoMeta: 'Lead',
  ocorridaEm: new Date('2026-12-31T11:00:00Z'),
  now,
  valor: null,
  vinculo: { modo: 'transmissao', atencao: false, datasetId: '111', pixel: { modo: 'existente', pixelId: '111' } },
  ambiguo: false,
  canal: 'site',
  envio: { corresponde: true, atendido: true, pagina: 'https://acme.com.br/', navegador: 'Mozilla', chaveComum: true },
  leadDeFormulario: true,
  correspondencia: { ph: ['hash'] },
}
const sale: WebCase = { ...base, acontecimento: 'venda', eventoMeta: 'Purchase', valor: { total: 10, moeda: 'BRL' }, canal: 'loja', envio: null }

describe('envio de formulário', () => {
  it('completo, pode sair', () => expect(assessWebCase(base)).toEqual([]))

  it('aponta cada dado que falta, e nada sobre o visitante sem autorização', () => {
    const envio = { ...base.envio!, pagina: null, navegador: null }
    expect(assessWebCase({ ...base, envio })).toEqual(['sinais_da_visita_ausentes', 'pagina_ausente'])
    expect(assessWebCase({ ...base, envio: { ...envio, chaveComum: false }, correspondencia: null })).toEqual([])
    expect(assessWebCase({ ...base, correspondencia: { client_user_agent: 'Mozilla' } })).toEqual(['sinais_insuficientes'])
    expect(assessWebCase({ ...base, envio: { ...base.envio!, corresponde: false } })).toEqual(['envio_nao_identificado'])
  })

  it('com Pixel, exige o mesmo conjunto de dados, a chave comum e a janela de 48 h', () => {
    const vinculo = { ...base.vinculo!, pixel: { modo: 'existente' as const, pixelId: '222' } }
    expect(assessWebCase({ ...base, vinculo })).toEqual(['pixel_divergente'])
    expect(assessWebCase({ ...base, envio: { ...base.envio!, chaveComum: false } })).toEqual(['pixel_sem_chave'])
    const late = { ...base, ocorridaEm: new Date('2026-12-29T12:00:00Z') }
    expect(assessWebCase(late)).toEqual(['pixel_janela_vencida'])
    expect(assessWebCase({ ...late, vinculo: { ...base.vinculo!, pixel: { modo: 'ausente', pixelId: null } }, envio: { ...base.envio!, chaveComum: false } })).toEqual([])
  })
})

describe('fato do CRM', () => {
  it('sem canal informado aguarda; WhatsApp é de outro conector', () => {
    expect(assessWebCase(sale)).toEqual([])
    expect(assessWebCase({ ...sale, canal: null })).toEqual(['canal_nao_informado'])
    expect(assessWebCase({ ...sale, canal: 'whatsapp' })).toEqual(['canal_de_mensagem'])
    const prazo = { limiteEm: now, expirado: false }
    expect(webStanding({ impedimentos: ['canal_nao_informado'], prazo })).toBe('aguardando')
    expect(webStanding({ impedimentos: ['canal_nao_informado', 'valor_ausente'], prazo })).toBe('bloqueado')
    expect(webStanding({ impedimentos: [], prazo: { ...prazo, expirado: true } })).toBe('expirado')
  })

  it('lead nascido de formulário não gera um segundo evento de lead', () => {
    const lead = { ...base, acontecimento: 'criacao_lead' as const, canal: 'loja' as const, envio: null }
    expect(assessWebCase(lead)).toEqual(['formulario_ja_registrado'])
    expect(assessWebCase({ ...lead, leadDeFormulario: false })).toEqual([])
  })

  it('vínculo e valor inválidos bloqueiam', () => {
    expect(assessWebCase({ ...sale, valor: null })).toEqual(['valor_ausente'])
    expect(assessWebCase({ ...sale, vinculo: { ...sale.vinculo!, modo: 'pausado' } })).toEqual(['vinculo_pausado'])
    expect(assessWebCase({ ...sale, vinculo: { ...sale.vinculo!, modo: 'revogado' } })).toEqual(['vinculo_atencao'])
    expect(assessWebCase({ ...sale, ambiguo: true })).toEqual(['destino_ambiguo'])
  })
})

describe('destino do fato', () => {
  const definitionId = new Types.ObjectId()
  const [siteA, siteB] = [new Types.ObjectId(), new Types.ObjectId()]
  const connection = (nome: string, siteIds: Types.ObjectId[]) => ({ nome, siteIds, modo: 'transmissao' as const, ativadaEm: new Date('2026-12-01T00:00:00Z'), mapeamentos: [{ eventoMeta: 'Lead', definitionId, desde: new Date('2026-12-01T00:00:00Z'), ate: null }] })
  const all = [connection('A', [siteA]), connection('B', [siteB]), connection('CRM', [])]
  const fact = { acontecimento: 'entrada_coluna' as const, eventos: [{ definitionId, versao: 1, nome: 'x' }], ocorridaEm: now }
  const names = (connections: typeof all, site: { formulario: boolean; siteId: unknown }) => routeFact(connections, fact, site).map((route) => route.connection.nome)

  it('envio vai só ao vínculo do site dele', () => {
    expect(names(all, { formulario: true, siteId: siteA })).toEqual(['A'])
    expect(names(all, { formulario: true, siteId: new Types.ObjectId() })).toEqual([])
    expect(names(all, { formulario: true, siteId: null })).toEqual([])
  })

  it('fato do CRM segue o site que trouxe o lead; sem site, o vínculo sem site', () => {
    expect(names(all, { formulario: false, siteId: siteB })).toEqual(['B'])
    expect(names(all, { formulario: false, siteId: new Types.ObjectId() })).toEqual(['CRM'])
    expect(names(all, { formulario: false, siteId: null })).toEqual(['CRM'])
    expect(names(all.slice(0, 2), { formulario: false, siteId: null })).toEqual(['A', 'B'])
  })
})
