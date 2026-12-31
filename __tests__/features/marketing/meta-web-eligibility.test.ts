import { Types } from 'mongoose'
import { describe, expect, it } from 'vitest'
import { assessWebCase, pixelKeyState, webStanding, type WebCase } from '@/features/marketing/conversions/destinations/meta-web/eligibility'
import { nextReach, routeFact } from '@/features/marketing/conversions/destinations/meta-web/mapping'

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
  rota: true,
  canal: 'site',
  envio: { corresponde: true, atendido: true, pagina: 'https://acme.com.br/', navegador: 'Mozilla', pixel: { id: '111', evento: 'Lead' } },
  leadDeFormulario: true,
  correspondencia: { ph: ['hash'] },
}
const sale: WebCase = { ...base, acontecimento: 'venda', eventoMeta: 'Purchase', valor: { total: 10, moeda: 'BRL' }, canal: 'loja', envio: null }

describe('envio de formulário', () => {
  it('completo, pode sair', () => expect(assessWebCase(base)).toEqual([]))

  it('aponta cada dado que falta, e nada sobre o visitante sem autorização', () => {
    const envio = { ...base.envio!, pagina: null, navegador: null }
    expect(assessWebCase({ ...base, envio })).toEqual(['sinais_da_visita_ausentes', 'pagina_ausente'])
    expect(assessWebCase({ ...base, envio: { ...envio, pixel: null }, correspondencia: null })).toEqual([])
    expect(assessWebCase({ ...base, correspondencia: { client_user_agent: 'Mozilla' } })).toEqual(['sinais_insuficientes'])
    expect(assessWebCase({ ...base, envio: { ...base.envio!, corresponde: false } })).toEqual(['envio_nao_identificado'])
  })

  it('com Pixel, exige o mesmo conjunto de dados, a chave comum e a janela de 48 h', () => {
    const vinculo = { ...base.vinculo!, pixel: { modo: 'existente' as const, pixelId: '222' } }
    expect(assessWebCase({ ...base, vinculo })).toEqual(['pixel_divergente'])
    expect(assessWebCase({ ...base, envio: { ...base.envio!, pixel: null } })).toEqual(['pixel_sem_chave'])
    const late = { ...base, ocorridaEm: new Date('2026-12-29T12:00:00Z') }
    expect(assessWebCase(late)).toEqual(['pixel_janela_vencida'])
    expect(assessWebCase({ ...late, vinculo: { ...base.vinculo!, pixel: { modo: 'ausente', pixelId: null } }, envio: { ...base.envio!, pixel: null } })).toEqual([])
  })

  it('o Pixel e o evento que o site mediu precisam ser os do vínculo, mesmo cadastrado sem Pixel', () => {
    const measured = (id: string, evento: string) => ({ ...base.envio!, pixel: { id, evento } })
    expect(assessWebCase({ ...base, envio: measured('111', 'Contact') })).toEqual(['pixel_evento_divergente'])
    expect(assessWebCase({ ...base, envio: measured('222', 'Lead') })).toEqual(['pixel_divergente'])
    const vinculo = { ...base.vinculo!, pixel: { modo: 'ausente' as const, pixelId: null } }
    expect(assessWebCase({ ...base, vinculo, envio: measured('222', 'Contact') })).toEqual(['pixel_divergente', 'pixel_evento_divergente'])
    expect(assessWebCase({ ...base, vinculo })).toEqual([])
  })

  it('a situação da chave é a deste envio', () => {
    const vinculo = { ...base.vinculo!, pixel: { modo: 'ausente' as const, pixelId: null } }
    const envio = { ...base.envio!, pixel: null }
    expect(pixelKeyState(base)).toBe('presente')
    expect(pixelKeyState({ ...base, envio })).toBe('ausente')
    expect(pixelKeyState({ ...base, eventoMeta: 'Contact' })).toBe('divergente')
    expect(pixelKeyState({ ...base, envio, vinculo })).toBe('nao_se_aplica')
    expect(pixelKeyState({ ...base, correspondencia: null })).toBeNull()
    expect(pixelKeyState(sale)).toBe('nao_se_aplica')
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
    expect(assessWebCase({ ...sale, rota: false })).toEqual(['fora_da_transmissao'])
  })
})

describe('destino do fato', () => {
  const definitionId = new Types.ObjectId()
  const [siteA, siteB] = [new Types.ObjectId(), new Types.ObjectId()]
  const connection = (nome: string, siteIds: Types.ObjectId[], semSite = false) => ({ nome, siteIds, semSite, modo: 'transmissao' as const, ativadaEm: new Date('2026-12-01T00:00:00Z'), mapeamentos: [{ eventoMeta: 'Lead', definitionId, desde: new Date('2026-12-01T00:00:00Z'), ate: null }] })
  const all = [connection('A', [siteA]), connection('B', [siteB]), connection('CRM', [])]
  const fact = { acontecimento: 'entrada_coluna' as const, eventos: [{ definitionId, versao: 1, nome: 'x' }], ocorridaEm: now }
  const names = (connections: typeof all, site: { formulario: boolean; siteId: unknown }) => routeFact(connections, fact, site).map((route) => route.connection.nome)

  it('envio vai só ao vínculo do site dele', () => {
    expect(names(all, { formulario: true, siteId: siteA })).toEqual(['A'])
    expect(names(all, { formulario: true, siteId: new Types.ObjectId() })).toEqual([])
    expect(names(all, { formulario: true, siteId: null })).toEqual([])
  })

  it('ampliar o alcance vale só para os fatos seguintes; reduzir vale na hora', () => {
    const [before, after] = [new Date(now.getTime() - 1000), new Date(now.getTime() + 1000)]
    const base = { ...connection('B', [siteB]), alcance: nextReach(null, { siteIds: [siteB], semSite: false }, before) }
    const edit = (siteIds: Types.ObjectId[], semSite: boolean, em: Date) => ({ ...base, siteIds, semSite, alcance: nextReach(base, { siteIds, semSite }, em) })
    const goes = (item: typeof base, siteId: unknown) => names([item], { formulario: false, siteId }).length === 1
    expect([goes(edit([siteB], true, after), null), goes(edit([siteB], true, before), null)]).toEqual([false, true])
    expect([goes(edit([siteB, siteA], false, after), siteA), goes(edit([siteB, siteA], false, after), siteB)]).toEqual([false, true])
    expect([goes(edit([], false, after), siteA), goes(edit([], false, before), siteA)]).toEqual([false, true])
    expect(goes(edit([siteA], false, before), siteB)).toBe(false)
  })

  it('escolher os sites de um vínculo geral mantém as vendas pendentes dos que ele continua atendendo', () => {
    const [start, after] = [new Date(now.getTime() - 1000), new Date(now.getTime() + 1000)]
    const edit = (item: ReturnType<typeof connection>, siteIds: Types.ObjectId[]) => ({ ...item, siteIds, alcance: nextReach(item, { siteIds, semSite: false }, after) })
    const sale = (siteId: unknown) => ({ formulario: false, siteId })
    const general = { ...connection('Geral', []), alcance: nextReach(null, { siteIds: [], semSite: false }, start) }
    const chosen = edit(general, [siteA])
    expect([siteA, siteB, null].map((siteId) => names([chosen], sale(siteId)))).toEqual([['Geral'], [], []])
    expect(names([chosen], { formulario: true, siteId: siteA })).toEqual([])
    expect(names([edit(chosen, [])], sale(siteA))).toEqual(['Geral'])
    // Retirar e reassociar o site abre um período novo, mesmo passando por um vínculo geral.
    const at = (item: ReturnType<typeof edit>, siteIds: Types.ObjectId[], seconds: number) => ({ ...item, siteIds, alcance: nextReach(item, { siteIds, semSite: false }, new Date(after.getTime() + seconds * 1000)) })
    const both = { ...connection('Dois', [siteA, siteB]), alcance: nextReach(null, { siteIds: [siteA, siteB], semSite: false }, start) }
    for (const back of [[siteA, siteB], []]) {
      const again = at(at(both, [siteB], 1), back, 2)
      expect([siteA, siteB].map((siteId) => names([again], sale(siteId)))).toEqual([[], ['Dois']])
    }
    expect(names([at(at(chosen, [], 1), [siteA], 2)], sale(siteA))).toEqual(['Geral'])
    // A venda era do vínculo do site: tirar o site dele não a entrega ao geral, nem depois de este escolher o site.
    const owner = { ...connection('Dono', [siteA]), alcance: nextReach(null, { siteIds: [siteA], semSite: false }, start) }
    expect(names([owner, general], sale(siteA))).toEqual(['Dono'])
    expect(names([edit(owner, [siteB]), general], sale(siteA))).toEqual([])
    expect(names([edit(owner, [siteB]), chosen], sale(siteA))).toEqual([])
  })

  it('fato do CRM segue o site que trouxe o lead; sem site, só quem aceita esses resultados', () => {
    expect(names(all, { formulario: false, siteId: siteB })).toEqual(['B'])
    expect(names(all, { formulario: false, siteId: new Types.ObjectId() })).toEqual(['CRM'])
    expect(names(all, { formulario: false, siteId: null })).toEqual(['CRM'])
    expect(names(all.slice(0, 2), { formulario: false, siteId: null })).toEqual([])
    expect(names([connection('A', [siteA]), connection('B', [siteB], true)], { formulario: false, siteId: null })).toEqual(['B'])
    // Aceitar os sem site não o torna destino do lead de outro site.
    expect(names([connection('B', [siteB], true)], { formulario: false, siteId: siteA })).toEqual([])
  })
})
