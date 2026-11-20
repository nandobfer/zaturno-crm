import { z } from "zod"

/** Evento (canal da empresa) quando o padrão da empresa muda: refaz a configuração efetiva. */
export const SALES_SETTINGS_EVENT = "sales-settings-updated"

/** Padrão da empresa: exibir e contabilizar as canceladas no histórico do cliente. */
export const DEFAULT_SHOW_CANCELLED = true

export const salesPreferencesSchema = z.object({ exibirCanceladas: z.boolean({ message: "Informe se as canceladas aparecem." }) })
export type SalesPreferencesInput = z.infer<typeof salesPreferencesSchema>

/** Preferência do usuário: o mesmo formato (apagar = `DELETE`). */
export const clientHistoryPreferenceSchema = salesPreferencesSchema
export type ClientHistoryPreferenceInput = SalesPreferencesInput
