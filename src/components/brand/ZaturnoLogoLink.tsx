"use client"

import type { ComponentProps, ReactNode } from "react"
import Link from "next/link"
import { cn } from "@/lib/utils"
import { PUBLIC_HOME_PATH } from "@/lib/auth/paths"
import { ZaturnoLogo } from "./ZaturnoLogo"

type ZaturnoLogoLinkProps = ComponentProps<typeof ZaturnoLogo> & {
    /** Conteúdo próprio no lugar de um único logo (ex.: símbolo no celular e logo com nome no computador). */
    children?: ReactNode
    linkClassName?: string
    onClick?: () => void
}

/** Todo logo Zaturno leva à página pública de apresentação (`/`), com ou sem sessão (ZC-9). */
export function ZaturnoLogoLink({ children, linkClassName, onClick, ...logo }: ZaturnoLogoLinkProps) {
    return (
        <Link
            href={PUBLIC_HOME_PATH}
            aria-label="Zaturno CRM: página inicial"
            onClick={onClick}
            className={cn("shrink-0 rounded-[6px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", linkClassName)}
        >
            {children ?? <ZaturnoLogo {...logo} />}
        </Link>
    )
}
