import { describe, expect, it } from 'vitest'
import { evaluateAudience, type AudienceClient } from '@/features/campaigns/utils/audience'
import { filterCampaignClients } from '@/features/campaigns/utils/campaign-clients-filter'
import type { CampaignClientDto } from '@/features/campaigns/types'
import { aggregateResults, resultsPeriod } from '@/features/classificador/services/results-service'
import { campaignHasProducts } from '@/features/campaigns/utils/campaign-products'
import { applicableFilters } from '@/features/campaigns/services/audience-service'
import type { ClassificadorAudienceContext } from '@/features/classificador/services/audience-classificador'

const client = (id: string, over: Partial<AudienceClient> = {}): AudienceClient => ({
  id, filialId: 'f1', cidade: 'Curitiba', uf: 'PR', optOut: false, contatos: [{ id: `ct-${id}`, whatsappValido: true }], etapa: null, interesse: null, campanhas: [],
  situacaoCompra: 'ativo', frequencia12m: null, frequencia24m: null, ...over,
})

describe('Classificador no público da campanha', () => {
  const clients = [
    client('ouro', { classificador: { classeId: 'o', nota: 80, recompra: 'atrasado', motivo: 'recompra_produto' } }),
    client('prata', { classificador: { classeId: 'p', nota: 50, recompra: 'aguardando', motivo: null } }),
    client('novo', { classificador: { classeId: null, nota: null, recompra: 'sem_ciclo', motivo: null } }),
    client('opt', { optOut: true, classificador: { classeId: 'o', nota: 90, recompra: 'momento', motivo: 'compra_familia' } }),
  ]

  it('classe (com "Sem classe") e recompra contam como fora dos filtros', () => {
    const result = evaluateAudience(clients, { filiais: 'todas', filtros: { classificador: { classes: ['o', 'sem_classe'] } } })
    expect(result.incluidos.map((item) => item.id)).toEqual(['ouro', 'novo'])
    expect(result.exclusoes.foraFiltros).toBe(1)
    expect(result.exclusoes.optOut).toBe(1)
    expect(evaluateAudience(clients, { filiais: 'todas', filtros: { classificador: { recompra: ['aguardando'] } } }).incluidos.map((item) => item.id)).toEqual(['prata'])
  })

  it('indicados pelos motivos escolhidos; opt-out continua fora', () => {
    const result = evaluateAudience(clients, { filiais: 'todas', filtros: { classificador: { indicados: { motivos: ['recompra_produto', 'compra_familia'] } } } })
    expect(result.incluidos.map((item) => item.id)).toEqual(['ouro'])
    expect(result.exclusoes.optOut).toBe(1)
  })

  it('"Comprou o produto" filtra pelo resultado resolvido no serviço', () => {
    const list = [client('sim', { comprouProduto: true }), client('nao', { comprouProduto: false })]
    expect(evaluateAudience(list, { filiais: 'todas', filtros: { produtosComprados: { productIds: ['p1'], meses: 6 } } }).incluidos.map((item) => item.id)).toEqual(['sim'])
  })

  it('sem oferta nem produtos, a campanha não tem indicados', () => {
    expect(campaignHasProducts({ modo: 'oferta', productIds: [] }, null)).toBe(false)
    expect(campaignHasProducts({ modo: 'nenhuma', productIds: [] }, null)).toBe(false)
    expect(campaignHasProducts({ modo: 'produtos', productIds: ['p1'] }, null)).toBe(true)
    expect(campaignHasProducts({ modo: 'oferta', productIds: [] }, 'of1')).toBe(true)
  })
})

describe('Clientes da campanha — classe e motivo congelados', () => {
  const row = (id: string, classificador: CampaignClientDto['classificador']): CampaignClientDto => ({
    clientId: id, razaoSocial: id, nomeFantasia: null, documento: '1', filial: null, vendedor: null, contatado: true, motivo: null, respondeu: false, leadId: null, etapa: null, convertido: false, valor: 0, volumes: {}, classificador,
  })
  const rows = [row('a', { classe: { nome: 'Ouro', cor: 'amarelo' }, motivo: 'recompra_produto', nota: 80 }), row('b', { classe: null, motivo: null, nota: null })]

  it('filtra por classe e por motivo (inclusive "não indicado")', () => {
    expect(filterCampaignClients(rows, { busca: '', situacao: 'todos', classe: ['Ouro'] }).map((item) => item.clientId)).toEqual(['a'])
    expect(filterCampaignClients(rows, { busca: '', situacao: 'todos', motivo: ['nao_indicado'] }).map((item) => item.clientId)).toEqual(['b'])
    expect(filterCampaignClients(rows, { busca: '', situacao: 'todos', classe: ['sem_classe'] }).map((item) => item.clientId)).toEqual(['b'])
  })
})

describe('Resultado das indicações', () => {
  it('taxa de resposta dos indicados × não indicados com a diferença em p.p., por motivo e por classe', () => {
    const result = aggregateResults([
      { campaignId: 'c1', motivo: 'recompra_produto', classeId: 'o', classeNome: 'Ouro', classeCor: 'amarelo', respondeu: true },
      { campaignId: 'c1', motivo: 'recompra_produto', classeId: 'o', classeNome: 'Ouro', classeCor: 'amarelo', respondeu: false },
      { campaignId: 'c1', motivo: null, classeId: 'p', classeNome: 'Prata', classeCor: 'cinza', respondeu: false },
      { campaignId: 'c1', motivo: null, classeId: 'p', classeNome: 'Prata', classeCor: 'cinza', respondeu: false },
      { campaignId: 'c1', motivo: null, classeId: null, classeNome: null, classeCor: null, respondeu: true },
      { campaignId: 'c1', motivo: null, classeId: null, classeNome: null, classeCor: null, respondeu: false },
    ])
    expect(result.campanhas.get('c1')).toMatchObject({ indicados: { enviados: 2, respostas: 1, taxa: 0.5 }, naoIndicados: { enviados: 4, respostas: 1, taxa: 0.25 }, diferencaPp: 25 })
    expect(result.porMotivo).toEqual([{ motivo: 'recompra_produto', enviados: 2, respostas: 1, taxa: 0.5 }])
    expect(result.porClasse.map((item) => item.nome)).toEqual(['Ouro', 'Prata', 'Sem classe'])
  })

  it('período padrão: últimos 90 dias', () => {
    const period = resultsPeriod({}, new Date('2026-10-20T15:00:00Z'))
    expect(period).toMatchObject({ de: '2026-07-22', ate: '2026-10-20' })
  })
})

describe('Classificador no segmento — filtros que dependem do estado da empresa', () => {
  const context = (over: Partial<ClassificadorAudienceContext> = {}): ClassificadorAudienceContext => ({
    classes: [], byClient: new Map(), temProdutos: true, semHistoricoProdutos: false, afinsAtivos: false, ...over,
  })
  const segment = { filiais: 'todas' as const, filtros: { classificador: { indicados: { motivos: ['recompra_produto' as const] } } } }

  it('empresa com o histórico de itens mantém o filtro Indicados', () => {
    expect(applicableFilters(segment, context()).filtros.classificador).toEqual({ indicados: { motivos: ['recompra_produto'] } })
  })
})
