"use client"

import { Smartphone } from "lucide-react"
import { useWhatsAppNumberOptions } from "@/features/whatsapp/numbers/hooks/useWhatsAppNumberOptions"

/**
 * Número de envio da campanha (ZC-37) no resumo e no detalhe: o título do número e, quando ele foi desativado ou
 * removido, a situação ao lado.
 */
export function CampaignNumberLabel({ numberId }: { numberId: string | null }) {
    const numbers = useWhatsAppNumberOptions({ todos: true })
    if (!numberId) return <span className="text-muted-foreground">Não escolhido</span>
    if (numbers.isLoading) return <span className="text-muted-foreground">Carregando…</span>
    const number = numbers.data?.find((item) => item.id === numberId)
    return (
        <span className="inline-flex items-center gap-1.5">
            <Smartphone className="h-4 w-4 text-muted-foreground" aria-hidden />
            {number ? number.titulo : "Número removido"}
            {number?.displayPhoneNumber && number.displayPhoneNumber !== number.titulo && <span className="text-muted-foreground">· {number.displayPhoneNumber}</span>}
            {number && !number.ativo && <span className="text-xs text-warning">(desativado)</span>}
        </span>
    )
}
