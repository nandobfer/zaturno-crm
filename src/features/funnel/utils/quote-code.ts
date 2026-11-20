/** Código da cotação (RN-047): "COT-" + 6 dígitos, sequencial por empresa. */
export const formatQuoteCode = (numero: number) => `COT-${String(numero).padStart(6, "0")}`

/** Sequência do código das cotações de uma empresa (separada da numeração das propostas). */
export const quoteCodeSequence = (companyId: string) => `quote:${companyId}`

/** Cotação gravada antes do código (enquanto a migração não roda): mostra só o início do id. */
export const quoteLabel = (quote: { codigo?: string | null; id: string }) => quote.codigo ?? `Cotação ${quote.id.slice(-6).toUpperCase()}`

const brl = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })

/** Mensagem padrão do envio da cotação com a janela aberta (MSG-053). */
export function quoteCaption(contatoNome: string, codigo: string, itens: number, total: number): string {
    const primeiro = contatoNome.trim().split(/\s+/)[0] ?? ""
    return `Olá${primeiro ? `, ${primeiro}` : ""}! Segue a cotação ${codigo} com ${itens} ${itens === 1 ? "item" : "itens"}, total de ${brl(total)}.`
}

/** Nome do arquivo da cotação. */
export const quoteFileName = (codigo: string) => `Cotacao-${codigo}.pdf`
