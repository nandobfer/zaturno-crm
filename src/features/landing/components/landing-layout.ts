import { PAGE_GUTTER_X } from "@/components/crm/page-gutter"

/** Contêiner das seções da página de apresentação: largura toda, com o respiro lateral padrão do sistema. */
export const LANDING_CONTAINER = `w-full ${PAGE_GUTTER_X}`

/** A arte do início só aparece a partir de `lg`; abaixo disso nem monta (landing e páginas dos agentes). */
export const LANDING_HERO_ART_MEDIA_QUERY = "(min-width: 1024px)"
