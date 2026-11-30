"use client"

import { Moon, Sun } from "lucide-react"
import { resolveThemeMode, THEME_MODES } from "@nandobfer/integracoes/tema"
import { useThemeMode } from "@nandobfer/integracoes/tema/react"
import { DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem } from "@/components/ui/dropdown-menu"
import { themeModeStorageKey, type ThemeMode } from "@/lib/zaturno/theme-mode"

export const THEME_LABELS: Record<ThemeMode, string> = { light: "Claro", dark: "Escuro" }
const THEME_ICONS = { light: Sun, dark: Moon } as const

/**
 * Tema da pessoa no menu do usuário (ZC-18, ZC-79): "Tema" + Claro/Escuro, com o ativo marcado. Troca na hora
 * (`<html>` e cookie `sp-theme-mode`) e o menu continua aberto, para comparar os temas sem reabrir.
 */
export function ThemeMenuGroup() {
    const { mode, setMode } = useThemeMode(themeModeStorageKey)

    return (
        <>
            <DropdownMenuLabel id="user-menu-theme-label" className="text-xs font-semibold text-muted-foreground">
                Tema
            </DropdownMenuLabel>
            <DropdownMenuRadioGroup aria-labelledby="user-menu-theme-label" value={mode} onValueChange={(value) => setMode(resolveThemeMode(value))}>
                {THEME_MODES.map((value) => {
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
