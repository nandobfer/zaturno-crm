"use client"

import Link from "next/link"
import { Button } from "@/components/zaturno/button"
import type { SubscribeFooterKind } from "../utils/subscribe-footer"

interface PlanSubscribeFooterProps {
    kind: SubscribeFooterKind
    label: string
    destaque: boolean
    seatsHref: string
    onSubscribe: () => void
}

/** Os rodapés que têm controle (o selo "Plano atual" fica no topo do card). */
export function hasSubscribeFooter(kind: SubscribeFooterKind): boolean {
    return kind === "assinar" || kind === "plano_atual_vagas"
}

/** Rodapé do card de plano no app (ZC-23, §5): o botão de assinar ou o link "Gerenciar vagas" do plano atual. */
export function PlanSubscribeFooter({ kind, label, destaque, seatsHref, onSubscribe }: PlanSubscribeFooterProps) {
    if (kind === "assinar") {
        return (
            <Button appearance={destaque ? "primary" : "default"} className="w-full" onClick={onSubscribe}>
                {label}
            </Button>
        )
    }
    if (kind === "plano_atual_vagas") {
        return (
            <Link href={seatsHref} className="text-body text-link underline-offset-2 hover:underline">
                Gerenciar vagas
            </Link>
        )
    }
    return null
}
