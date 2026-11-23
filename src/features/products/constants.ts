import type { ScreenTab } from "@/features/layout/tabs/screen-tabs"

/** Constantes dos produtos compartilhadas por modelo, API e telas (sem dependência do Mongoose). */

/** Imagem do produto: PNG, JPG ou WEBP de até 2 MB, no storage S3 da empresa. */
export const PRODUCT_IMAGE_TYPES: Record<string, string> = {
    "image/png": "png",
    "image/jpeg": "jpg",
    "image/webp": "webp",
}
export const PRODUCT_IMAGE_MAX_BYTES = 2 * 1024 * 1024

/** De onde veio o cadastro (tag do produto): tela, planilha ou API de entrada. */
export const PRODUCT_ORIGINS = ["manual", "planilha", "api"] as const
export type ProductOrigin = (typeof PRODUCT_ORIGINS)[number]

/**
 * Condições de pagamento da empresa: a base `a_vista` (preço cheio) sempre existe; as
 * demais (2x, 3x…) dizem se o preço informado é o valor da PARCELA ou o TOTAL. Parcelas e valor
 * informado não mudam depois de criadas (os preços gravados dependem deles).
 */
export const PAYMENT_CONDITION_VALUE_MODES = ["parcela", "total"] as const
export type PaymentConditionValueMode = (typeof PAYMENT_CONDITION_VALUE_MODES)[number]
export const PAYMENT_CONDITION_LIMITS = { ativas: 20, rotulo: 40, parcelas: 24 } as const
export const BASE_CONDITION_LABEL = "À vista"

/** Evento de tempo real (canal da empresa): condições criadas, alteradas, arquivadas ou reordenadas. */
export const PAYMENT_CONDITIONS_EVENT = "payment-conditions-updated"

/** Evento de tempo real (canais da empresa) quando produtos mudam. */
export const PRODUCTS_EVENT = "products-updated"

export const PRODUCTS_PATH = "/produtos"
export const OFFERS_PATH = "/ofertas"

/** Abas do produto salvo, cada uma no caminho (`/{empresa}/produtos/{id}/precos`, ZC-27); Estoque só com fonte de estoque. */
export const PRODUCT_SCREEN_TABS = [
    { id: "geral", label: "Geral" },
    { id: "precos", label: "Preços" },
    { id: "ofertas", label: "Ofertas" },
    { id: "estoque", label: "Estoque", permissoes: ["stock.view"] },
] as const satisfies readonly ScreenTab[]
