/** Evento de tempo real (canal `private-company-{companyId}-all`): algum perfil da empresa mudou. */
export const COMPANY_ROLES_EVENT = "company-roles-changed"

/** Caminho da tela dentro da empresa (`/{slug}/perfis`). */
export const COMPANY_ROLES_SEGMENT = "/perfis"

export const companyRolesPath = (slug: string) => `/${slug}${COMPANY_ROLES_SEGMENT}`
