/**
 * Bolsão de CLIENTES (issue #50): clientes sem dono (`Client.vendedorId` nulo). Cada cliente sem
 * dono guarda desde quando, por que e de quem saiu (`Client.bolsao`), para as abas Bolsão da
 * Minha carteira e da tela Carteiras. Funções puras, usadas em todo ponto que grava o vendedor.
 */

/** Nome do Bolsão nas telas de clientes (no lugar de "Sem vendedor"). */
export const CLIENT_BOLSAO_LABEL = "Bolsão"

/** Vendedor do cliente nas telas: o nome; sem vendedor, "Bolsão"; vendedor sem perfil, "Vendedor sem acesso". */
export function clientSellerLabel(client: { vendedorId: string | null; vendedorNome: string | null }): string {
    if (client.vendedorNome) return client.vendedorNome
    return client.vendedorId ? "Vendedor sem acesso" : CLIENT_BOLSAO_LABEL
}

/** Evento de tempo real: o cliente entrou ou saiu do Bolsão (`{ clientId, noBolsao }`). */
export const CLIENT_BOLSAO_EVENT = "client-bolsao-changed"

/** Valor do filtro de vendedor que traz os clientes do Bolsão (`?vendedor=sem`). */
export const BOLSAO_SELLER_FILTER = "sem"

export const CLIENT_BOLSAO_MOTIVOS = ["devolvido", "sem_contato", "sem_venda", "sem_acesso_filial", "nunca_teve_dono"] as const
export type ClientBolsaoMotivo = (typeof CLIENT_BOLSAO_MOTIVOS)[number]

export interface ClientBolsaoMark {
    desde: Date
    motivo: ClientBolsaoMotivo
    /** Quem era o dono antes de o cliente vir ao Bolsão (nulo quando nunca teve dono). */
    deUserId: string | null
    /** Dias do prazo em "Voltou de {nome} sem venda em {N} dias" (issue #245). */
    dias?: number | null
}

/** "Devolvido por {nome}", "Voltou de {nome} por falta de contato", "Voltou de {nome} sem venda em {N} dias"… */
export function clientBolsaoReasonLabel(motivo: ClientBolsaoMotivo, deNome: string | null, dias?: number | null): string {
    switch (motivo) {
        case "devolvido":
            return deNome ? `Devolvido por ${deNome}` : "Devolvido"
        case "sem_contato":
            return deNome ? `Voltou de ${deNome} por falta de contato` : "Voltou por falta de contato"
        case "sem_venda": {
            const prazo = dias ? ` sem venda em ${dias} dias` : " sem venda"
            return deNome ? `Voltou de ${deNome}${prazo}` : `Voltou${prazo}`
        }
        case "sem_acesso_filial":
            return "Vendedor sem acesso à filial"
        case "nunca_teve_dono":
            return "Nunca teve dono"
    }
}

/** Motivo da troca de vendedor (`setClientSeller`) → motivo do Bolsão quando o cliente fica sem dono. */
export function bolsaoMotivoForRelease(motivo: string): ClientBolsaoMotivo {
    if (motivo === "sem_contato") return "sem_contato"
    if (motivo === "sem_venda") return "sem_venda"
    if (motivo === "sem_acesso_filial") return "sem_acesso_filial"
    return "devolvido"
}

export interface BolsaoTransitionInput {
    /** Vendedor antes da gravação; `undefined` = cliente novo. */
    before: string | null | undefined
    after: string | null
    /** Marca atual (para não reiniciar o tempo de quem já está no Bolsão). */
    current: ClientBolsaoMark | null | undefined
    motivo: ClientBolsaoMotivo
    now: Date
    /** Dias do prazo quando o motivo é `sem_venda`. */
    dias?: number | null
}

/**
 * Nova marca do Bolsão para a gravação: com dono → `null`; continua sem dono → mantém a marca
 * (ou cria, se faltar); perde o dono → marca com o motivo e o dono anterior; nasce sem dono →
 * "Nunca teve dono". Devolve `undefined` quando nada muda.
 */
export function bolsaoTransition(input: BolsaoTransitionInput): ClientBolsaoMark | null | undefined {
    if (input.after) return input.current ? null : undefined
    if (input.before === undefined) return { desde: input.now, motivo: "nunca_teve_dono", deUserId: null }
    if (!input.before) return input.current ? undefined : { desde: input.now, motivo: "nunca_teve_dono", deUserId: null }
    return { desde: input.now, motivo: input.motivo, deUserId: input.before, ...(input.dias ? { dias: input.dias } : {}) }
}
