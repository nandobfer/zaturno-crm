"use client"

import type { MouseEvent } from "react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { CircleHelp } from "lucide-react"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"
import { companySlugFromPath } from "@/features/view-as/utils/view-as-navigation"
import { buildHelpHref, HELP_PATH } from "@/features/learning/utils/help-origin"

export const HELP_LABEL = "Ajuda e treinamentos"

/**
 * Botão "Ajuda e treinamentos" da barra superior (Aprender, #222), em todas as telas:
 * - dentro do CRM de uma empresa, leva ao Início do Aprender lembrando a empresa e a tela de onde veio
 *   (`?empresa=<slug>&voltar=<caminho completo com a query string>`);
 * - na Administração e no hub, leva ao Início sem origem;
 * - dentro do Aprender, fica marcado como ativo.
 * O endereço com a query string é lido do navegador no clique (a barra não depende de `useSearchParams`).
 */
export function HelpButton() {
    const pathname = usePathname() ?? "/"
    const router = useRouter()
    const slug = companySlugFromPath(pathname)
    const active = pathname === HELP_PATH || pathname.startsWith(`${HELP_PATH}/`)
    const href = slug ? buildHelpHref(slug, pathname) : HELP_PATH

    const onClick = (event: MouseEvent<HTMLAnchorElement>) => {
        if (!slug || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
        event.preventDefault()
        router.push(buildHelpHref(slug, `${window.location.pathname}${window.location.search}`))
    }

    return (
        <TooltipProvider delayDuration={150}>
            <Tooltip>
                <TooltipTrigger asChild>
                    <Link
                        href={href}
                        onClick={onClick}
                        aria-label={HELP_LABEL}
                        aria-current={active ? "page" : undefined}
                        data-active={active ? "true" : undefined}
                        className={cn(
                            "flex h-9 w-9 shrink-0 items-center justify-center rounded-[6px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                            active && "bg-muted text-primary",
                        )}
                    >
                        <CircleHelp className="h-4 w-4 shrink-0" aria-hidden />
                    </Link>
                </TooltipTrigger>
                <TooltipContent>{HELP_LABEL}</TooltipContent>
            </Tooltip>
        </TooltipProvider>
    )
}
