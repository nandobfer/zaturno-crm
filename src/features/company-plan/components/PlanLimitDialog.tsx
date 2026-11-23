"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { Gauge } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import { Modal } from "@/components/zaturno/modal"
import { PLAN_LIMIT_EVENT } from "@/lib/api"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { MY_PLAN_CATALOG_PATH, MY_PLAN_PATH, PLAN_LIMIT_TITLE, PLAN_UPGRADE_LABEL } from "../constants"

interface PlanLimitDialogProps {
    /** Empresa aberta (no CRM): o "Melhorar plano" leva à página de planos dela. Na administração, sem botão. */
    slug?: string
}

/**
 * Aviso de bloqueio pelo limite do plano (ZC-12): abre quando qualquer ação da tela recebe 409 `PLAN_LIMIT_REACHED`
 * (evento do axios do projeto). O texto vem do servidor ("Seu plano … permite …", com o saldo nas operações em lote).
 * "Melhorar plano" só para quem pode alterar o plano; no limite de usuários com vaga adicional contratável (`details.vagas`,
 * ZC-23), também "Contratar vagas", que leva ao bloco Usuários do Meu plano.
 */
export function PlanLimitDialog({ slug }: PlanLimitDialogProps) {
    const permissions = usePermissions()
    const canUpgrade = Boolean(slug) && permissions.can("company_plan.manage")
    const [message, setMessage] = useState<string | null>(null)
    const [seats, setSeats] = useState(false)

    useEffect(() => {
        const onLimit = (event: Event) => {
            const detail = (event as CustomEvent<{ message: string; details?: { vagas?: boolean } | null }>).detail
            setSeats(detail?.details?.vagas === true)
            setMessage(detail?.message || "Seu plano não permite esta operação.")
        }
        window.addEventListener(PLAN_LIMIT_EVENT, onLimit)
        return () => window.removeEventListener(PLAN_LIMIT_EVENT, onLimit)
    }, [])

    const close = () => setMessage(null)
    return (
        <Modal
            open={message !== null}
            onOpenChange={(open) => !open && close()}
            icon={Gauge}
            title={PLAN_LIMIT_TITLE}
            footer={
                <>
                    <Button type="button" onClick={close}>
                        Fechar
                    </Button>
                    {canUpgrade && seats && (
                        <Button asChild>
                            <Link href={`/${slug}${MY_PLAN_PATH}#usuarios`} onClick={close}>
                                Contratar vagas
                            </Link>
                        </Button>
                    )}
                    {canUpgrade && (
                        <Button asChild appearance="primary">
                            <Link href={`/${slug}${MY_PLAN_CATALOG_PATH}`} onClick={close}>
                                {PLAN_UPGRADE_LABEL}
                            </Link>
                        </Button>
                    )}
                </>
            }
        >
            <p className="text-body text-default" data-testid="plan-limit-message">
                {message}
            </p>
        </Modal>
    )
}
