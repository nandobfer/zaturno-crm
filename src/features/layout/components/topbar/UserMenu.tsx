"use client"

import Link from "next/link"
import { ChevronDown, LogOut, Settings2, UserRound } from "lucide-react"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { InitialsText } from "@/components/ui/initials-text"
import { signOut } from "@/features/auth/session-client"
import { useCurrentUser } from "@/features/users/hooks/useCurrentUser"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { adminHomeHref } from "../../navigation"
import { ThemeMenuGroup } from "./ThemeMenuGroup"

/**
 * Menu do usuário na barra superior (#188): avatar, nome e cargos (estes a partir de 768px). Ao abrir: nome e
 * e-mail, o tema (Padrão/Claro/Escuro, ZC-18), Meu perfil (#298), Administração (só para quem acessa alguma tela dela), a versão do sistema e Sair — o único Sair.
 */
export function UserMenu() {
    const { data: me } = useCurrentUser()
    const { canAny, isLoading } = usePermissions()
    const adminHref = isLoading ? null : adminHomeHref(canAny)
    const roles = me?.cargos.map((role) => role.nome).join(", ") ?? ""

    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <button
                    type="button"
                    aria-label={`Menu do usuário${me?.nome ? ` (${me.nome})` : ""}`}
                    className="flex h-10 min-w-0 items-center gap-2 rounded-[6px] px-1.5 text-left transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-muted"
                >
                    {me?.fotoUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element -- foto do perfil por URL assinada do storage
                        <img src={me.fotoUrl} alt="" aria-hidden className="h-8 w-8 shrink-0 rounded-full object-cover" />
                    ) : (
                        <span aria-hidden className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted text-[11px] font-semibold text-foreground">
                            <InitialsText name={me?.nome} />
                        </span>
                    )}
                    <span className="hidden min-w-0 flex-col md:flex">
                        <span className="max-w-[10rem] truncate text-xs font-semibold text-foreground">{me?.nome ?? "…"}</span>
                        {roles && <span className="max-w-[10rem] truncate text-[11px] text-muted-foreground">{roles}</span>}
                    </span>
                    <ChevronDown className="hidden h-3.5 w-3.5 shrink-0 text-muted-foreground md:block" aria-hidden />
                </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-64">
                <DropdownMenuLabel className="flex flex-col gap-0.5 font-normal">
                    <span className="truncate text-sm font-semibold text-foreground">{me?.nome}</span>
                    <span className="truncate text-xs text-muted-foreground">{me?.email}</span>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <ThemeMenuGroup />
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild>
                    <Link href="/perfil">
                        <UserRound className="h-4 w-4" aria-hidden />
                        Meu perfil
                    </Link>
                </DropdownMenuItem>
                {adminHref && (
                    <DropdownMenuItem asChild>
                        <Link href={adminHref}>
                            <Settings2 className="h-4 w-4" aria-hidden />
                            Administração
                        </Link>
                    </DropdownMenuItem>
                )}
                <p className="px-2 py-1.5 text-xs text-muted-foreground">Versão {process.env.APP_VERSION}</p>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => void signOut()} className="text-destructive focus:text-destructive">
                    <LogOut className="h-4 w-4" aria-hidden />
                    Sair
                </DropdownMenuItem>
            </DropdownMenuContent>
        </DropdownMenu>
    )
}
