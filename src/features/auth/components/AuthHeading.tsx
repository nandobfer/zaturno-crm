import type { ReactNode } from "react"

/**
 * Título e subtítulo da moldura de entrada, como na referência: título grande em branco (com destaque no neon),
 * subtítulo cinza em até duas linhas e o traço neon vertical à esquerda.
 */
export function AuthHeading({ title, subtitle }: { title: ReactNode; subtitle?: string }) {
    return (
        <header className="relative mb-9 pl-[1.875rem]">
            <span
                aria-hidden
                data-testid="auth-heading-bar"
                className="absolute left-0 top-0 h-[calc(100%-1.25rem)] w-[3px] rounded-full"
                style={{
                    background: "linear-gradient(to bottom, color-mix(in oklab, var(--zaturno-destaque) 35%, transparent), var(--zaturno-destaque) 45%, color-mix(in oklab, var(--zaturno-destaque) 30%, transparent))",
                    boxShadow: "0 0 10px color-mix(in oklab, var(--zaturno-destaque) 55%, transparent)",
                }}
            />
            <h1 className="text-[2rem] font-bold leading-[1.15] tracking-tight text-default sm:text-[2.375rem]">{title}</h1>
            {subtitle && <p className="mt-4 max-w-[24.5rem] text-[1.0625rem] leading-[1.625rem] text-subtle">{subtitle}</p>}
        </header>
    )
}

export const AUTH_SUBTITLE = "Gerencie seus leads, vendas e oportunidades em um só lugar."
