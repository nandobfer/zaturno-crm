"use client"

import { useState } from "react"
import { Alert } from "@/components/zaturno/alert"
import { Button } from "@/components/zaturno/button"
import { ConfirmDialog } from "@/components/zaturno/confirm-dialog"
import { Lozenge } from "@/components/zaturno/lozenge"
import { TextField } from "@/components/zaturno/text-field"
import { BILLING_MESSAGES } from "@/features/billing/constants"
import { useRegisterWebhook } from "@/features/billing/hooks/usePaymentsAdmin"
import type { PaymentsStatusDto } from "@/features/billing/types"
import { formatDayTime } from "@/features/company-plan/utils/format"

const MODE_LABEL = { teste: "Modo Teste", producao: "Produção" } as const

/**
 * Webhook do gateway (ZC-23, D14): situação no modo em uso, "Registrar webhook" (o Zaturno gera o segredo e registra
 * pela API) e "Registrar de novo" com confirmação. Sem endereço https público, o registro fica bloqueado com o motivo.
 */
export function PaymentsWebhookBlock({ status, canEdit }: { status: PaymentsStatusDto; canEdit: boolean }) {
    const register = useRegisterWebhook()
    const [confirming, setConfirming] = useState(false)
    const registered = status.webhook.registrado
    const ready = Boolean(status.gateway && status.chaveConfigurada && status.chaveNoModoCerto)
    return (
        <div className="flex flex-col gap-200" data-testid="payments-webhook">
            <div className="flex flex-wrap items-center gap-100">
                <Lozenge appearance={registered ? "success" : "warning"} isBold>
                    {registered ? "Webhook registrado" : "Webhook não registrado"}
                </Lozenge>
                <Lozenge appearance="information">{MODE_LABEL[status.modo]}</Lozenge>
                {status.disponivel && <Lozenge appearance="success">Pagamento disponível</Lozenge>}
            </div>
            <TextField id="payments-webhook-url" label="Endereço do webhook" inputClassName="font-mono text-xs" value={status.webhook.url ?? status.urlEsperada} readOnly />
            {registered && status.webhook.registradoEm && <p className="text-body-small text-subtle">Registrado em {formatDayTime(status.webhook.registradoEm)}</p>}
            {!status.urlPublica && <Alert appearance="warning">{BILLING_MESSAGES.webhookNeedsHttps}</Alert>}
            {status.gateway && !status.chaveConfigurada && <Alert appearance="warning">Informe a chave de API do {MODE_LABEL[status.modo]} e salve antes de registrar o webhook.</Alert>}
            {status.gateway && status.chaveConfigurada && !status.chaveNoModoCerto && (
                <Alert appearance="danger">A chave informada é de outro ambiente: o {MODE_LABEL[status.modo]} usa {status.modo === "teste" ? "abc_dev_" : "abc_prod_"}.</Alert>
            )}
            {status.webhook.anteriorPendente && <Alert appearance="information">O webhook anterior ainda não foi removido; ele continua aceito até o próximo registro.</Alert>}
            {status.recusas.total > 0 && status.recusas.ultimaEm && (
                <p className="text-body-small text-subtle">
                    Entregas recusadas pela verificação (aproximado): cerca de {status.recusas.total.toLocaleString("pt-BR")} · última em {formatDayTime(status.recusas.ultimaEm)}
                </p>
            )}
            {canEdit && (
                <div>
                    <Button
                        appearance={registered ? "default" : "primary"}
                        disabled={!ready || !status.urlPublica}
                        isLoading={register.isPending}
                        onClick={() => (registered ? setConfirming(true) : register.mutate())}
                    >
                        {registered ? "Registrar de novo" : "Registrar webhook"}
                    </Button>
                </div>
            )}
            <ConfirmDialog
                open={confirming}
                onOpenChange={setConfirming}
                appearance="primary"
                title="Registrar o webhook de novo?"
                description="Um segredo novo é gerado e o webhook é criado de novo no gateway. O anterior é removido em seguida; durante a troca, os dois são aceitos."
                confirmLabel="Registrar de novo"
                onConfirm={() => register.mutateAsync().then(() => undefined)}
            />
        </div>
    )
}
