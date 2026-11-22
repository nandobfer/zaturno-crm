import type { PermissionKey } from "@/lib/permissions/catalog"

/**
 * Quem lê regionais, filiais e o uso de filiais em Cadastros › Empresa (ZC-17): quem vê o cadastro ou quem edita/importa
 * filiais — um perfil com `company.branches.edit` não pode tomar 403 na lista que vai editar.
 */
export const OWN_BRANCHES_READ_KEYS = ["company.data.view", "company.branches.edit", "company.branches.import"] as const satisfies readonly PermissionKey[]
