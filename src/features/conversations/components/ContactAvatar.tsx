import { InitialsText } from "@/components/ui/initials-text"
import { cn } from "@/lib/utils"

/** Avatar com iniciais (o canal não fornece foto do contato); nome só com código → ícone de pessoa. */
export function ContactAvatar({ name, className }: { name: string; className?: string }) {
    return (
        <span aria-hidden data-testid="contact-avatar" className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-wa-icon/25 text-sm font-semibold text-wa-text", className)}>
            <InitialsText name={name} />
        </span>
    )
}
