"use client"

import { motion, useReducedMotion } from "framer-motion"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Skeleton } from "@/components/ui/skeleton"
import { formatPhoneNumber } from "@/features/whatsapp/evolution/phone"
import type { WhatsAppWebProfileDto } from "@/features/whatsapp/evolution/types"

const initials = (name: string) =>
    name
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase() ?? "")
        .join("") || "W"

/** Perfil do celular conectado (copiado do Opex): foto, nome do WhatsApp e o número com máscara. */
export function ConnectedProfile({ profile }: { profile: WhatsAppWebProfileDto }) {
    const reduceMotion = useReducedMotion()
    const name = profile.name?.trim() || "WhatsApp sem nome de exibição"
    return (
        <motion.div initial={reduceMotion ? false : { opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }} className="flex items-center gap-3" data-testid="whatsapp-web-profile">
            <Avatar className="h-12 w-12 text-base">
                {profile.pictureUrl && <AvatarImage src={profile.pictureUrl} alt="" />}
                <AvatarFallback>{initials(profile.name ?? "")}</AvatarFallback>
            </Avatar>
            <div className="min-w-0">
                <p className="truncate text-sm font-semibold">{name}</p>
                <p className="truncate text-sm text-muted-foreground">{formatPhoneNumber(profile.number) ?? "Número não informado"}</p>
            </div>
        </motion.div>
    )
}

export function ConnectedProfileSkeleton() {
    return (
        <div className="flex items-center gap-3" aria-hidden>
            <Skeleton className="h-12 w-12 rounded-full" />
            <div className="flex-1 space-y-2">
                <Skeleton className="h-4 w-40" />
                <Skeleton className="h-4 w-56" />
            </div>
        </div>
    )
}
