import type { PermissionKey } from "@/lib/permissions/catalog"

/**
 * Quem lê regionais, filiais e o uso de filiais em Cadastros › Empresa (ZC-17): quem vê o cadastro ou quem edita/importa
 * filiais — um perfil com `company.branches.edit` não pode tomar 403 na lista que vai editar.
 */
export const OWN_BRANCHES_READ_KEYS = ["company.data.view", "company.branches.edit", "company.branches.import"] as const satisfies readonly PermissionKey[]

/**
 * Abas do cadastro da empresa, as MESMAS na Administração (`/administracao/empresas/{id}`) e na própria empresa
 * (Cadastros › Empresa, ZC-17). Aqui (e não no componente) para o catálogo de elementos dos guias (ZC-24) ler no servidor.
 */
export const COMPANY_TABS = [
    { id: "dados", label: "Dados gerais", icon: "building-2" },
    { id: "tema", label: "Tema", icon: "palette" },
    { id: "regionais", label: "Regionais", icon: "map" },
    { id: "filiais", label: "Filiais", icon: "map-pin" },
] as const
export type CompanyTab = (typeof COMPANY_TABS)[number]["id"]
