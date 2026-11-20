import type { ProposalItemDto } from "../types"
import { proposalVariables, validUntil, type ProposalVariables } from "./proposal-text"

/**
 * Cotação de EXEMPLO para a prévia do modelo em Configurações › Vendas (rotulada como exemplo na
 * tela). Na ficha, a prévia usa a cotação e o cliente reais.
 */
export const SAMPLE_ITEMS: ProposalItemDto[] = [
    { descricao: "PNEU-18565R15 · Pneu 185/65 R15", unidade: "un", quantidade: 4, precoTabela: 459.9, precoUnitario: 413.91, subtotal: 1655.64, ofertaNome: "Oferta do mês" },
    { descricao: "SRV-ALIN · Alinhamento 3D", unidade: "serv", quantidade: 1, precoTabela: 120, precoUnitario: 120, subtotal: 120, ofertaNome: null },
]

export const SAMPLE_TOTAL = 1775.64
export const SAMPLE_ECONOMY = 183.96

/** Validade e pagamento de exemplo: no modelo eles não existem, são informados em cada proposta. */
export const SAMPLE_VALIDITY_DAYS = 7
export const SAMPLE_PAYMENT = "30/60/90 dias no boleto (exemplo)"

export function sampleVariables(input: { empresaNome: string; filialNome: string; vendedorNome: string; pagamento?: string; validadeDias?: number }): ProposalVariables {
    const validadeDias = input.validadeDias ?? SAMPLE_VALIDITY_DAYS
    const now = new Date()
    return proposalVariables({
        contatoNome: "Maria Souza",
        clienteNome: "Cliente Exemplo Ltda",
        clienteNomeFantasia: "Exemplo Agro",
        clienteDocumento: "12.345.678/0001-90",
        clienteCidade: "Maringá",
        clienteUf: "PR",
        responsavelNome: input.vendedorNome,
        empresaNome: input.empresaNome,
        filialNome: input.filialNome,
        vendedor: { nome: input.vendedorNome, telefone: "(44) 99999-0000", email: "vendas@exemplo.com.br" },
        numero: "000123",
        total: SAMPLE_TOTAL,
        economia: SAMPLE_ECONOMY,
        pagamento: input.pagamento ?? SAMPLE_PAYMENT,
        validaAte: validUntil(now, Number.isFinite(validadeDias) ? validadeDias : 0),
        emitidaEm: now,
    })
}
