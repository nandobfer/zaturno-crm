"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/zaturno/button"
import type { PublicPlanDto } from "@/features/plans/types"
import { PlanCycleDialog } from "./PlanCycleDialog"

interface LandingSubscribeButtonProps {
    plan: PublicPlanDto
    label: string
    /** Destino de cada ciclo, já decidido pelo servidor (visitante: entrada/cadastro com volta para `/assinar`). */
    hrefFor: (ciclo: "mensal" | "anual") => string
}

/** Botão de assinar do card da landing (ZC-23): escolhe o ciclo e segue para `/assinar` (ou entrada/cadastro). */
export function LandingSubscribeButton({ plan, label, hrefFor }: LandingSubscribeButtonProps) {
    const router = useRouter()
    const [open, setOpen] = useState(false)
    const [pending, setPending] = useState(false)
    return (
        <>
            <Button appearance={plan.destaque ? "primary" : "default"} className="w-full" onClick={() => setOpen(true)}>
                {label}
            </Button>
            <PlanCycleDialog
                plan={plan}
                open={open}
                onOpenChange={setOpen}
                pending={pending}
                onChoose={(ciclo) => {
                    setPending(true)
                    router.push(hrefFor(ciclo))
                }}
            />
        </>
    )
}
