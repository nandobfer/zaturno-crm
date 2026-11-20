import type { UseFormReturn } from "react-hook-form"
import type { CustomFieldDto } from "@/features/custom-fields/types"
import type { ClientData, ClientInput } from "../schemas"

/**
 * Contexto do formulário de cliente: com filiais na empresa, a filial é obrigatória; `campos` são os
 * campos personalizados EDITÁVEIS (validados com `buildCustomFieldValuesSchema`). `filialAtual` só na
 * edição por quem pode trocar a filial: trocar exige o motivo (`motivoFilial`).
 */
export interface ClientFormContext {
    possuiFiliais: boolean
    campos?: CustomFieldDto[]
    filialAtual?: string | null
}

/** Valores do formulário: o cliente + o motivo da troca de filial (só na edição). */
export type ClientFormValues = ClientInput & { motivoFilial?: string }
export type ClientFormData = ClientData & { motivoFilial?: string }

/** A filial mudou na edição (de uma filial para outra): pede o motivo e troca pelo endpoint próprio. */
export const branchChanged = (values: { filialId?: string | null }, filialAtual: string | null | undefined) => Boolean(filialAtual && values.filialId && values.filialId !== filialAtual)

export type ClientFormApi = UseFormReturn<ClientFormValues, ClientFormContext, ClientFormData>
