import type { CSSProperties } from "react"
import { KanbanSquare, LayoutDashboard, MessageSquare } from "lucide-react"
import type { CompanyMenu } from "@/lib/companies/identity"
import { CompanySeal } from "@/features/layout/components/topbar/CompanySeal"

type Mode = "default" | "light" | "dark"

const MODES: readonly { mode: Mode; label: string }[] = [
    { mode: "default", label: "Padrão" },
    { mode: "light", label: "Claro" },
    { mode: "dark", label: "Escuro" },
]

const DARK_TEXT = { text: "rgb(255 255 255 / 0.72)", active: "var(--sp-brand-bold-light)", activeText: "#FFFFFF" }
const LIGHT_TEXT = { text: "var(--sp-text-subtle)", active: "var(--sp-brand-bold-light)", activeText: "#FFFFFF" }

/**
 * Cores do menu da prévia, as mesmas de `.crm-sidebar` (crm.css). Calculadas aqui porque a prévia mostra os três
 * temas ao mesmo tempo, dentro da página no tema de quem edita.
 */
function sidebarLook(mode: Mode, menu: CompanyMenu): { style: CSSProperties; text: string; active: string; activeText: string } {
    const neutral = (scheme: "light" | "dark") => ({ colorScheme: scheme, backgroundColor: "var(--sp-elevation-surface-raised)" })
    if (mode === "dark") return { style: neutral("dark"), ...DARK_TEXT }
    if (mode === "light") return { style: neutral("light"), ...LIGHT_TEXT }
    if (menu === "escuro") return { style: neutral("dark"), ...DARK_TEXT }
    if (menu === "claro") return { style: neutral("light"), ...LIGHT_TEXT, active: "var(--sp-background-brand-subtlest)", activeText: "var(--sp-text-brand)" }
    return { style: { backgroundColor: "color-mix(in oklab, var(--sp-brand-bold-light), black 50%)" }, ...DARK_TEXT }
}

interface CompanyFramePreviewProps {
    nome: string
    logoUrl: string | null
    icone: string
    menu: CompanyMenu
}

/** Prévia da moldura (#189): barra superior (sempre neutra) e menu lateral nos três temas. Decorativa. */
export function CompanyFramePreview({ nome, logoUrl, icone, menu }: CompanyFramePreviewProps) {
    return (
        <div className="grid grid-cols-3 gap-2" aria-hidden>
            {MODES.map(({ mode, label }) => {
                const look = sidebarLook(mode, menu)
                return (
                    <figure key={mode} className="space-y-1">
                        <div data-frame-mode={mode} style={{ colorScheme: mode === "dark" ? "dark" : "light" }} className="overflow-hidden rounded-md border border-border bg-background">
                            <div className="flex h-5 items-center gap-1 border-b border-border bg-card px-1.5">
                                <CompanySeal logoUrl={logoUrl} icone={icone} size="xs" />
                                <span className="truncate text-[8px] font-semibold text-foreground">{nome || "Nome do CRM"}</span>
                            </div>
                            <div className="flex h-20">
                                <div data-testid={`frame-sidebar-${mode}`} style={look.style} className="flex w-12 flex-col gap-0.5 p-1">
                                    {[LayoutDashboard, KanbanSquare, MessageSquare].map((Icon, index) => (
                                        <span
                                            key={index}
                                            className="flex h-3.5 items-center rounded-[2px] px-1"
                                            style={index === 0 ? { backgroundColor: look.active, color: look.activeText } : { color: look.text }}
                                        >
                                            <Icon className="h-2 w-2" />
                                        </span>
                                    ))}
                                </div>
                                <div className="flex flex-1 flex-col gap-1 p-1.5">
                                    <span className="h-1 w-10 rounded bg-muted" />
                                    <span className="h-1 w-14 rounded bg-muted" />
                                    <span className="mt-auto h-2.5 w-10 rounded-[2px] bg-primary" />
                                </div>
                            </div>
                        </div>
                        <figcaption className="text-center text-[11px] text-muted-foreground">{label}</figcaption>
                    </figure>
                )
            })}
        </div>
    )
}
