import type { QuotePreviewDto } from '@/features/funnel/types'

/** Conteúdo da cotação como o simulador devolve (o mesmo do PDF). */
export const QUOTE_DOCUMENT: QuotePreviewDto = {
  codigo: 'Simulação',
  geradaEm: '19/10/2026, 10:00',
  empresaNome: 'Royal Enfield Maringá',
  logoUrl: null,
  filialNome: 'Maringá Centro',
  precosUf: 'PR',
  clienteNome: 'Fernando Burgos Fernandes',
  clienteDocumento: '123.456.789-09',
  contatoNome: 'Fernando Burgos Fernandes',
  itens: [{ descricao: 'MET-350 · Meteor 350', unidade: 'un', quantidade: 1, precoTabela: 24990, precoUnitario: 24000, subtotal: 24000, ofertaNome: 'Semana Royal' }],
  total: 24000,
  economia: 990,
  validade: 'Válida até 26/10/2026',
  observacao: '',
  vendedor: { nome: 'Carlos Lima', telefone: '(44) 99999-0000', email: 'carlos@exemplo.com' },
}
