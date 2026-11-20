import { Check } from "lucide-react"
import { cn } from "@/lib/utils"

interface InteractiveButtonsProps {
    buttons: Array<{ id: string; title: string }>
    /** Só a ÚLTIMA mensagem, com cliente fora de opt-out, ainda aceita escolha (FR-038). */
    active: boolean
    chosenId: string | null
}

/**
 * Botões interativos da mensagem. Quem escolhe é o cliente, no WhatsApp: aqui eles mostram o
 * estado (ativo, encerrado ou escolhido) e a escolha vira registro histórico.
 */
export function InteractiveButtons({ buttons, active, chosenId }: InteractiveButtonsProps) {
    const open = active && !chosenId
    return (
        <ul className="mt-1.5 grid gap-1 border-t border-wa-border pt-1.5" aria-label="Botões da mensagem">
            {buttons.map((button) => {
                const chosen = button.id === chosenId
                const state = chosen ? "escolhido" : open ? "ativo" : "inativo"
                return (
                    <li
                        key={button.id}
                        data-state={state}
                        title={open ? "O cliente pode escolher esta opção no WhatsApp" : chosen ? "Opção escolhida pelo cliente" : "Opção encerrada"}
                        className={cn(
                            "flex items-center justify-center gap-1 rounded-md px-2 py-1 text-center text-[13px] font-medium",
                            state === "ativo" && "text-wa-read",
                            state === "inativo" && "text-wa-muted/60 line-through decoration-transparent",
                            state === "escolhido" && "bg-wa-panel text-wa-text",
                        )}
                    >
                        {chosen && <Check className="h-3.5 w-3.5" aria-hidden />}
                        {button.title}
                    </li>
                )
            })}
        </ul>
    )
}
