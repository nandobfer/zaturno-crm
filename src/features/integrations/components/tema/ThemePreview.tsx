"use client"

import type { CSSProperties } from "react"
import { derivePlatformTheme, platformThemeContrast, platformThemeVars, type PlatformTheme } from "@/lib/platform-theme/derive"

/**
 * Prévia do tema com a cor ainda não salva: a moldura (barra, menu com item ativo, botão e cartão) no Escuro, no
 * Claro e no Padrão, e as cores geradas. Os trechos recebem as `--zt-*` calculadas e recalculam os tokens.
 */

const swatches = (theme: PlatformTheme) => [
    { label: "Destaque (escuro)", color: theme.brand.dark.bold },
    { label: "Destaque (claro)", color: theme.brand.light.bold },
    { label: "Painel", color: theme.panel.bg },
    { label: "Fundo (escuro)", color: theme.neutrals["elevation-surface"].dark },
    { label: "Superfície (escuro)", color: theme.neutrals["elevation-surface-raised"].dark },
    { label: "Borda (escuro)", color: theme.neutrals.border.dark },
    { label: "Texto (escuro)", color: theme.neutrals.text.dark },
    { label: "Fundo (claro)", color: theme.neutrals["elevation-surface"].light },
]

function Frame({ label, scheme, panel, style }: { label: string; scheme: "light" | "dark"; panel: boolean; style: CSSProperties }) {
    return (
        <figure className="space-y-1.5">
            <figcaption className="text-body-small text-subtle">{label}</figcaption>
            <div data-theme={scheme} data-brand="zaturno" style={{ ...style, colorScheme: scheme }} className="overflow-hidden rounded-lg border border-default bg-surface" aria-hidden>
                <div className="flex h-7 items-center gap-1.5 border-b border-default px-2" style={panel ? { background: "var(--zaturno-painel)", colorScheme: "dark" } : undefined}>
                    <span className="size-2.5 rounded-full bg-brand-bold" />
                    <span className="h-1.5 w-12 rounded-full bg-[var(--sp-text-subtlest)]" />
                </div>
                <div className="flex h-24">
                    <div className="w-14 space-y-1.5 p-1.5" style={{ background: panel ? "var(--zaturno-painel)" : "var(--sp-elevation-surface-raised)" }}>
                        <span className="block h-3 rounded-sm" style={{ background: panel ? "var(--zaturno-destaque)" : "var(--sp-background-brand-bold)" }} />
                        <span className="block h-1.5 w-9 rounded-full bg-[var(--sp-text-subtlest)]" />
                        <span className="block h-1.5 w-7 rounded-full bg-[var(--sp-text-subtlest)]" />
                    </div>
                    <div className="flex-1 space-y-2 p-2">
                        <div className="space-y-1 rounded-md border border-default bg-surface-raised p-1.5">
                            <span className="block h-1.5 w-16 rounded-full bg-[var(--sp-text)]" />
                            <span className="block h-1.5 w-10 rounded-full bg-[var(--sp-text-subtlest)]" />
                        </div>
                        <span className="inline-flex h-5 items-center rounded-md bg-brand-bold px-2 text-[10px] font-semibold text-inverse">Salvar</span>
                        <span className="ml-2 text-[10px] font-medium text-brand">Link</span>
                    </div>
                </div>
            </div>
        </figure>
    )
}

export function ThemePreview({ primaria }: { primaria: string }) {
    const theme = derivePlatformTheme(primaria)
    const style = platformThemeVars(theme) as CSSProperties
    const contrast = platformThemeContrast(theme)
    return (
        <div className="space-y-4" data-testid="platform-theme-preview">
            <div className="grid gap-3 sm:grid-cols-3">
                <Frame label="Escuro" scheme="dark" panel={false} style={style} />
                <Frame label="Claro" scheme="light" panel={false} style={style} />
                <Frame label="Padrão (hub e administração)" scheme="light" panel style={style} />
            </div>
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Cores geradas">
                {swatches(theme).map((item) => (
                    <li key={item.label} className="flex items-center gap-2 text-body-small text-subtle">
                        <span className="size-5 shrink-0 rounded border border-default" style={{ background: item.color }} aria-hidden />
                        <span className="min-w-0">
                            <span className="block truncate">{item.label}</span>
                            <span className="font-mono text-subtlest">{item.color}</span>
                        </span>
                    </li>
                ))}
            </ul>
            <p className="text-body-small text-subtlest" data-testid="platform-theme-contrast">
                Contraste do texto sobre o destaque: {contrast.dark.toFixed(1)}:1 no Escuro e {contrast.light.toFixed(1)}:1 no Claro (mínimo 4,5:1).
            </p>
        </div>
    )
}
