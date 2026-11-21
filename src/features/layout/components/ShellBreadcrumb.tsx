"use client"

import { createContext, Fragment, useSyncExternalStore } from "react"
import Link from "next/link"
import { ChevronRight } from "lucide-react"
import { listReturnHref } from "../utils/list-return"
import { APP_HOME_PATH } from "@/lib/auth/paths"

/** Trilha de uma tela de detalhe, passada pelo `PageHeader` ao caminho da moldura. */
export interface ShellTrail {
    label: string
    href: string
    /** Título da tela (só quando é texto). */
    title?: string
}

/** Presente quando a moldura desenha o caminho (CRM e administração): o `PageHeader` entrega a trilha a ele em vez de desenhar a própria. */
export const ShellTrailContext = createContext<((trail: ShellTrail | null) => void) | null>(null)

const noSubscription = () => () => {}

/** Endereço da lista com os filtros guardados; no servidor (e na hidratação), a lista sem filtros. */
export function useListReturnHref(href: string | undefined): string {
    return useSyncExternalStore(noSubscription, () => (href ? listReturnHref(href) : ""), () => href ?? "")
}

interface ShellBreadcrumbProps {
    /** Segundo item do caminho: o CRM aberto ou a administração. */
    root: { label: string; href: string }
    /** Item do menu aberto; `isDetail` = tela abaixo dele (o nome vira link de volta à lista). */
    page?: { title: string; href: string; isDetail: boolean }
    trail: ShellTrail | null
}

type Crumb = { label: string; href?: string }

/**
 * Caminho no topo das telas de um CRM e da administração (#188): "Zaturno › {CRM ou Administração} › {página}" e,
 * no detalhe, a lista (com os filtros que estavam aplicados) e o título da tela. Caminho, não título: o `h1` é o da
 * própria página.
 */
export function ShellBreadcrumb({ root, page, trail }: ShellBreadcrumbProps) {
    const pageHref = useListReturnHref(page?.isDetail ? page.href : undefined)
    const trailHref = useListReturnHref(page?.isDetail && trail && trail.href !== page.href ? trail.href : undefined)

    const crumbs: Crumb[] = [{ label: "Zaturno", href: APP_HOME_PATH }, root]
    if (page) crumbs.push({ label: page.title, href: page.isDetail ? pageHref : undefined })
    if (page?.isDetail && trail) {
        if (trailHref) crumbs.push({ label: trail.label, href: trailHref })
        if (trail.title) crumbs.push({ label: trail.title })
    }

    return (
        <nav aria-label="Caminho" className="mb-4 flex min-w-0 flex-wrap items-center gap-1 text-sm text-muted-foreground">
            {crumbs.map((crumb, index) => (
                <Fragment key={index}>
                    {index > 0 && <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden />}
                    {crumb.href ? (
                        <Link href={crumb.href} className="rounded-[4px] hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                            {crumb.label}
                        </Link>
                    ) : (
                        <span aria-current={index === crumbs.length - 1 ? "page" : undefined} className="truncate text-foreground">
                            {crumb.label}
                        </span>
                    )}
                </Fragment>
            ))}
        </nav>
    )
}
