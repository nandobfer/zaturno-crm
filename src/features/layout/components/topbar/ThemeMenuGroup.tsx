"use client"

import { Monitor, Moon, Sun } from "lucide-react"
import { DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem } from "@/components/ui/dropdown-menu"
import { resolveThemeMode } from "@/lib/theme/preference"
import type { ThemeMode } from "@/lib/zaturno/theme-mode"
import { useThemeMode } from "../../hooks/useThemeMode"

export const THEME_LABELS: Record<ThemeMode, string> = { default: "Padrão", light: "Claro", dark: "Escuro" }
const THEME_ICONS = { default: Monitor, light: Sun, dark: Moon } as const

/**
 * Tema da pessoa no menu do usuário (ZC-18): "Tema" + Padrão/Claro/Escuro, com o ativo marcado. Troca na hora
 * (`<html>` e cookie `sp-theme-mode`) e o menu continua aberto, para comparar os temas sem reabrir.
 */
export function ThemeMenuGroup() {
    const { mode, setMode, modes } = useThemeMode()

    return (
        <>
            <DropdownMenuLabel id="user-menu-theme-label" className="text-xs font-semibold text-muted-foreground">
                Tema
            </DropdownMenuLabel>
            <DropdownMenuRadioGroup aria-labelledby="user-menu-theme-label" value={mode} onValueChange={(value) => setMode(resolveThemeMode(value))}>
                {modes.map((value) => {
                    const Icon = THEME_ICONS[value]
                    return (
                        <DropdownMenuRadioItem key={value} value={value} onSelect={(event) => event.preventDefault()} className="gap-2">
                            <Icon className="h-4 w-4" aria-hidden />
                            {THEME_LABELS[value]}
                        </DropdownMenuRadioItem>
                    )
                })}
            </DropdownMenuRadioGroup>
        </>
    )
}
