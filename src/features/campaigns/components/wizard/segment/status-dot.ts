import type { PurchaseStatus } from "@/features/clients/constants"

/** Cor do ponto de cada situação de compra (chips do filtro e "Por situação" do painel, #197). */
export const STATUS_DOT: Record<PurchaseStatus, string> = {
    ativo: "bg-success-bold",
    em_risco: "bg-warning-bold",
    inativo: "bg-danger-bold",
    sem_compra: "bg-neutral-bold",
}
