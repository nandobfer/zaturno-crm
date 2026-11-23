import type { GuideRouteOptionDto } from "@/features/guides/types"

/** Rótulo de uma tela no seletor: "Dashboard (/{empresa}/dashboard)". */
export function routeOptionLabel(route: Pick<GuideRouteOptionDto, "padrao" | "titulo">): string {
    return `${route.titulo} (${route.padrao})`
}
