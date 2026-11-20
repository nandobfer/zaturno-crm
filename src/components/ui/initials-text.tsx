import { UserRound } from "lucide-react"
import { initials } from "@/lib/text/initials"
import { cn } from "@/lib/utils"

interface InitialsTextProps {
    name: string | null | undefined
    iconClassName?: string
}

/**
 * Conteúdo de avatar com iniciais (`@/lib/text/initials`): as letras ou, sem nenhuma palavra
 * válida (ex.: só o código do cliente), o ícone de pessoa. O contêiner (tamanho, cor, forma) fica com quem usa.
 */
export function InitialsText({ name, iconClassName }: InitialsTextProps) {
    const letters = initials(name)
    if (letters) return <>{letters}</>
    return <UserRound data-initials-fallback="person" className={cn("h-[55%] w-[55%]", iconClassName)} aria-hidden />
}
