import type { ScreenTab } from "@/features/layout/tabs/screen-tabs"

/** Abas da integração Storage S3, cada uma no caminho (`/administracao/integracoes/storage_s3/consumo`, ZC-27). */
export const STORAGE_TABS = [
    { id: "geral", label: "Geral" },
    { id: "consumo", label: "Consumo" },
] as const satisfies readonly ScreenTab[]
export type StorageTab = (typeof STORAGE_TABS)[number]["id"]
