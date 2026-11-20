import { describe, expect, it } from 'vitest'
import { filterCampaignClients, situationCounts } from '@/features/campaigns/utils/campaign-clients-filter'
import type { CampaignClientDto } from '@/features/campaigns/types'

const client = (patch: Partial<CampaignClientDto>): CampaignClientDto => ({
  clientId: 'c',
  razaoSocial: 'Cliente',
  nomeFantasia: null,
  documento: '12345678000190',
  filial: null,
  vendedor: null,
  contatado: false,
  motivo: 'fila',
  respondeu: false,
  leadId: null,
  etapa: null,
  convertido: false,
  valor: 0,
  volumes: {},
  ...patch,
})

const clients = [
  client({ clientId: '1', razaoSocial: 'Transportes Bom Jesus Ltda', documento: '10345678000110', contatado: true, motivo: null, convertido: true, vendedor: { id: 'u1', nome: 'Milena Rocha' } }),
  client({ clientId: '2', razaoSocial: 'Agro Vale Verde S/A', documento: '11382678000113', contatado: true, motivo: null }),
  client({ clientId: '3', razaoSocial: 'Fazenda Santa Inês', documento: '13456678000119', motivo: 'sem_whatsapp' }),
]

describe('tela de clientes da campanha', () => {
  it('conta cada situação para os contadores do filtro', () => {
    expect(situationCounts(clients)).toEqual({ todos: 3, contatados: 2, nao_contatados: 1, convertidos: 1 })
  })

  it('busca tolera erro de digitação e acento, e acha pelo vendedor', () => {
    expect(filterCampaignClients(clients, { busca: 'fazenda santa ines', situacao: 'todos' }).map((item) => item.clientId)).toEqual(['3'])
    expect(filterCampaignClients(clients, { busca: 'Trasnportes', situacao: 'todos' }).map((item) => item.clientId)).toEqual(['1'])
    expect(filterCampaignClients(clients, { busca: 'milena', situacao: 'todos' }).map((item) => item.clientId)).toEqual(['1'])
  })

  it('busca por documento com ou sem máscara e combina com a situação', () => {
    expect(filterCampaignClients(clients, { busca: '11.382.678/0001-13', situacao: 'todos' }).map((item) => item.clientId)).toEqual(['2'])
    expect(filterCampaignClients(clients, { busca: '11382678', situacao: 'todos' }).map((item) => item.clientId)).toEqual(['2'])
    expect(filterCampaignClients(clients, { busca: '11382678', situacao: 'nao_contatados' })).toEqual([])
  })
})
