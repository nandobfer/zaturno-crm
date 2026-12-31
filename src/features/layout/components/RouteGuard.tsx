"use client"

import type { ReactNode } from "react"
import { usePathname } from "next/navigation"
import { LoaderCircle } from "lucide-react"
import type { PermissionKey } from "@/lib/permissions/catalog"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { adminHomeHref } from "../navigation"
import { companyHomeHref } from "../utils/company-home"
import { requiresForPath, type ShellArea } from "../utils/route-permissions"
import { AccessDenied } from "./AccessDenied"
import { APP_HOME_PATH } from "@/lib/auth/paths"

/**
 * Faz a URL respeitar a permissão (copiado do Smart Desk). ISTO É UX, NÃO SEGURANÇA: as rotas
 * de API revalidam autenticação, empresa, permissão e escopo. Sem permissão, o aviso aparece na
 * própria tela, nunca com redirecionamento (#225).
 */
export function RouteGuard({ children, area }: { children: ReactNode; area: ShellArea }) {
    const pathname = usePathname()
    const { canAny, isLoading } = usePermissions()

    const requires = requiresForPath(pathname, area)
    if (!requires) return <>{children}</>
    if (isLoading) {
        return (
            <div className="flex min-h-[50vh] items-center justify-center" role="status" aria-busy="true" aria-label="Carregando permissões">
                <LoaderCircle className="h-8 w-8 animate-spin text-primary" aria-hidden="true" />
                <span className="sr-only">Carregando permissões...</span>
            </div>
        )
    }
    if (requires.includes("marketing.view")&&requires.includes("funnel.view")?!requires.every(key=>canAny([key])):!canAny(requires)) return <AccessDenied homeHref={allowedHomeHref(area, pathname, canAny)} />
    return <>{children}</>
}

/** Primeira tela que o perfil acessa na área (empresa ou administração). */
export function allowedHomeHref(area: ShellArea, pathname: string, canAny: (keys: readonly PermissionKey[]) => boolean): string | null {
    if (area === "admin") return adminHomeHref(canAny)
    if (area === "learning") return "/aprender"
    if (area === "company") {
        const slug = pathname.split("/").filter(Boolean)[0]
        return slug ? companyHomeHref(slug, canAny) : null
    }
    return APP_HOME_PATH
}
