"use client"

import { useContext, useLayoutEffect, type ReactNode } from "react"
import Link from "next/link"
import { motion } from "framer-motion"
import { ArrowLeft, ChevronRight } from "lucide-react"
import { buttonVariants } from "@/components/zaturno/button"
import { Tooltip } from "@/components/zaturno/tooltip"
import { ShellTrailContext, useListReturnHref } from "./ShellBreadcrumb"

export interface PageTrail {
    /** Nome da lista (ex.: "Campanhas"). */
    label: string
    /** Endereço da lista; volta com os filtros que estavam aplicados nela. */
    href: string
}

export interface PageBack {
    /** Endereço de volta (ex.: a lista de provedores de IA). */
    href: string
    /** Nome acessível e dica do botão (ex.: "Voltar aos provedores"). */
    label: string
}

interface PageHeaderProps {
    title: ReactNode
    /** Selo ou status ao lado do título. */
    titleAdornment?: ReactNode
    description?: ReactNode
    /** Ações da página, à direita na linha do título. */
    actions?: ReactNode
    /**
     * Tela de detalhe: lista de volta. Num CRM, entra no caminho da moldura ("… › Campanhas › {título}"); fora
     * dele, vira a trilha "Campanhas › {título}" acima do título.
     */
    trail?: PageTrail
    /** Botão de voltar (só ícone, com dica) imediatamente à esquerda do título; sem ele, o título fica como sempre. */
    back?: PageBack
    /** Conteúdo abaixo da descrição (ex.: dados extras da ficha). */
    children?: ReactNode
    className?: string
}

/**
 * Cabeçalho das páginas (#188): um só título principal (18px no celular, 24px a partir de 768px), ações na
 * mesma linha, à direita, descrição abaixo e, no detalhe, a trilha de volta (no caminho da moldura, num CRM) e,
 * opcionalmente, o botão de voltar à esquerda do título (`back`), que não se separa dele ao quebrar a linha.
 * O espaçamento externo é o da moldura: o cabeçalho não define margens.
 */
export function PageHeader({ title, titleAdornment, description, actions, trail, back, children, className }: PageHeaderProps) {
    const setShellTrail = useContext(ShellTrailContext)
    const backHref = useListReturnHref(setShellTrail ? undefined : trail?.href)
    const trailLabel = trail?.label
    const trailHref = trail?.href
    const titleText = typeof title === "string" ? title : undefined
    const heading = <h1 className="min-w-0 break-words text-lg font-semibold leading-tight md:text-2xl">{title}</h1>
    // Antes da pintura: o caminho já aparece completo, sem piscar.
    useLayoutEffect(() => {
        if (!setShellTrail || !trailLabel || !trailHref) return
        setShellTrail({ label: trailLabel, href: trailHref, title: titleText })
        return () => setShellTrail(null)
    }, [setShellTrail, trailLabel, trailHref, titleText])

    return (
        <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2, ease: "easeOut" }} className={className ?? "space-y-1"}>
            {trail && !setShellTrail && (
                <nav aria-label="Trilha" className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
                    <Link href={backHref} className="shrink-0 rounded-[4px] hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                        {trail.label}
                    </Link>
                    <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden />
                    <span aria-current="page" className="truncate">
                        {title}
                    </span>
                </nav>
            )}
            <div data-page-header-row="" className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
                <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                    {back ? (
                        <div className="flex min-w-0 items-center gap-2">
                            <Tooltip content={back.label}>
                                <Link href={back.href} aria-label={back.label} className={buttonVariants({ appearance: "subtle", size: "sm", iconOnly: true })}>
                                    <ArrowLeft className="h-4 w-4" aria-hidden />
                                </Link>
                            </Tooltip>
                            {heading}
                        </div>
                    ) : (
                        heading
                    )}
                    {titleAdornment}
                </div>
                {actions && (
                    <div data-header-actions="" className="flex flex-wrap items-center justify-end gap-2">
                        {actions}
                    </div>
                )}
            </div>
            {description && <div className="text-sm text-muted-foreground">{description}</div>}
            {children}
        </motion.div>
    )
}
