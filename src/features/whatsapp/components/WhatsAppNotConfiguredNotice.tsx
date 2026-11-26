"use client"

import Link from "next/link"
import { MessageCircleOff, Settings } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { cn } from "@/lib/utils"
import { CAMPAIGN_REQUIRES_META_MESSAGE, WHATSAPP_NOT_CONFIGURED_MESSAGE, whatsAppSettingsHref } from "../constants"

/**
 * Aviso "O WhatsApp não está configurado para esta empresa." (campanhas, propostas, cotações e
 * conversas). Quem pode cadastrar o número (`settings.whatsapp.edit`) vê o atalho para a aba WhatsApp.
 * ZC-47: `variant="campaign"` — empresa só com instâncias de WhatsApp Web: campanhas precisam de um número da Meta API.
 */
export function WhatsAppNotConfiguredNotice({ className, compact = false, variant = "default" }: { className?: string; compact?: boolean; variant?: "default" | "campaign" }) {
    const slug = useCompanySlug()
    const { can } = usePermissions()
    return (
        <div role="status" data-variant={variant} className={cn("flex flex-col items-center gap-2 text-center text-sm text-muted-foreground", compact ? "py-3" : "py-8", className)}>
            <MessageCircleOff className="h-6 w-6 text-amber-600" aria-hidden />
            <p>{variant === "campaign" ? CAMPAIGN_REQUIRES_META_MESSAGE : WHATSAPP_NOT_CONFIGURED_MESSAGE}</p>
            {can("settings.whatsapp.edit") && slug && (
                <Button asChild variant="outline" size="sm">
                    <Link href={whatsAppSettingsHref(slug)}>
                        <Settings aria-hidden /> {variant === "campaign" ? "Cadastrar um número da Meta API" : "Configurar o WhatsApp"}
                    </Link>
                </Button>
            )}
        </div>
    )
}
