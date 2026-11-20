import { createElement } from "react"
import { cn } from "@/lib/utils"
import { companyIcon } from "@/lib/companies/identity"

interface CompanySealProps {
    /** Logo do cadastro; `null` (ou onde o logo não entra, como o seletor de CRM) usa o ícone. */
    logoUrl: string | null
    /** Ícone do cadastro (#189); ausente ou desconhecido = prédio. */
    icone?: string | null
    /** Cor da empresa (hex do cadastro); ausente = a marca do trecho (`--sp-brand-bold-light`). */
    color?: string
    size?: "xs" | "sm" | "md" | "lg"
    className?: string
}

const SIZES = {
    /** Miniatura da prévia da moldura. */
    xs: "h-3 w-3 rounded-[2px] [&_svg]:h-2 [&_svg]:w-2",
    sm: "h-6 w-6 rounded-[4px] [&_svg]:h-4 [&_svg]:w-4",
    md: "h-8 w-8 rounded-[6px] [&_svg]:h-5 [&_svg]:w-5",
    lg: "h-12 w-12 rounded-[8px] [&_svg]:h-6 [&_svg]:w-6",
} as const

/**
 * Selo da empresa (#188/#189): o logo em fundo branco ou, sem logo, o ícone do cadastro na cor da empresa.
 * Decorativo (o nome vem ao lado).
 */
export function CompanySeal({ logoUrl, icone, color, size = "md", className }: CompanySealProps) {
    if (logoUrl) {
        return (
            // eslint-disable-next-line @next/next/no-img-element -- URL assinada do storage (domínio configurável)
            <img src={logoUrl} alt="" aria-hidden className={cn("shrink-0 border border-border bg-white object-contain p-0.5", SIZES[size], className)} />
        )
    }
    return (
        <span
            aria-hidden
            data-testid="company-seal-icon"
            data-icon={icone ?? "predio"}
            className={cn("flex shrink-0 items-center justify-center text-white", SIZES[size], className)}
            style={{ backgroundColor: color ?? "var(--sp-brand-bold-light)" }}
        >
            {createElement(companyIcon(icone))}
        </span>
    )
}
