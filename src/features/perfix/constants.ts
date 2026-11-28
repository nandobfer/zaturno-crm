/** Abas da integração Perfix (no caminho: `/administracao/integracoes/perfix/<aba>`, ZC-27). */
export const PERFIX_TABS = [
    { id: "geral", label: "Geral" },
    { id: "perfis", label: "Perfis" },
    { id: "escopos", label: "Escopos" },
] as const

export type PerfixTab = (typeof PERFIX_TABS)[number]["id"]

/** Identidade nas consultas à API pública do GitHub (versão nova do Perfix). */
export const PERFIX_USER_AGENT = "zaturno-crm"
