import { brasiliaDay, brasiliaDayStart } from "@/features/offers/constants"
import { addDays } from "./return-rule"

/**
 * Prazo para vender cliente do Bolsão (issue #245, item 3.1): o cliente que sai do Bolsão para uma
 * vendedora fica "em teste" por N dias. Vendeu no prazo → segue a Devolução ao Bolsão normal; não
 * vendeu → volta ao Bolsão, com aviso M dias antes. O prazo é congelado na entrada (`Client.carteiraTeste`):
 * mudar a configuração vale só para quem entrar depois. Funções puras.
 */

export interface SaleTrialSettings {
    ativo: boolean
    dias: number
    diasAviso: number
}

/** Prazo gravado no cliente: volta ao Bolsão no início do dia `ate` (Brasília) se não houver venda. */
export interface SaleTrial {
    desde: Date
    ate: Date
    dias: number
    diasAviso: number
    /** Aviso "volta ao Bolsão em {n} dias" já dado (não se repete). */
    avisadoEm: Date | null
}

/**
 * Eventos de troca de dono que tiram o cliente do Bolsão para uma vendedora: Assumir do Bolsão,
 * atribuir conversa do Bolsão / "Atribuir a…" / atender "Pedir mais clientes" (`atribuicao`) e o pedido
 * aprovado de um cliente sem dono (`pedido`). Transferência, importação, cadastro, edição, vínculo e
 * venda não entram.
 */
export const SALE_TRIAL_EVENTS: ReadonlySet<string> = new Set(["bolsao", "atribuicao", "pedido"])

/** O cliente entra em teste: estava sem dono, ganhou uma vendedora por um evento de saída do Bolsão. */
export function startsSaleTrial(input: { before: string | null; after: string | null; motivo: string; settings: SaleTrialSettings }): boolean {
    return input.settings.ativo && !input.before && Boolean(input.after) && SALE_TRIAL_EVENTS.has(input.motivo)
}

/** Prazo novo a partir de agora (o dia da volta é o início do dia `hoje + dias` em Brasília). */
export function newSaleTrial(settings: SaleTrialSettings, now: Date): SaleTrial {
    return { desde: now, ate: brasiliaDayStart(addDays(brasiliaDay(now), settings.dias)), dias: settings.dias, diasAviso: settings.diasAviso, avisadoEm: null }
}

/** Dias inteiros até a volta (0 = volta na próxima execução da rotina). */
export function saleTrialDaysLeft(ate: Date | string, now: Date): number {
    const to = new Date(`${brasiliaDay(new Date(ate))}T12:00:00.000Z`).getTime()
    const from = new Date(`${brasiliaDay(now)}T12:00:00.000Z`).getTime()
    return Math.max(0, Math.round((to - from) / 86_400_000))
}

/** Início do dia a partir do qual o aviso é dado: `ate − diasAviso`. */
export function saleTrialWarningFrom(trial: Pick<SaleTrial, "ate" | "diasAviso">): Date {
    return brasiliaDayStart(addDays(brasiliaDay(new Date(trial.ate)), -trial.diasAviso))
}

/** "Sem venda: volta ao Bolsão em {n} dias". */
export function saleTrialBadgeLabel(days: number): string {
    if (days <= 0) return "Sem venda: volta ao Bolsão hoje"
    return days === 1 ? "Sem venda: volta ao Bolsão em 1 dia" : `Sem venda: volta ao Bolsão em ${days} dias`
}

/** "{cliente} volta ao Bolsão em {n} dias se não houver venda". */
export function saleTrialWarningText(cliente: string, dias: number): string {
    return `${cliente} volta ao Bolsão em ${dias} ${dias === 1 ? "dia" : "dias"} se não houver venda`
}
