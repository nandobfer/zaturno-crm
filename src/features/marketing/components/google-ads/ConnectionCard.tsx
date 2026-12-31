"use client"

import { useState } from "react"
import { toast } from "sonner"
import { Alert } from "@/components/zaturno/alert"
import { Button } from "@/components/zaturno/button"
import { Checkbox } from "@/components/zaturno/checkbox"
import { ConfirmDialog } from "@/components/zaturno/confirm-dialog"
import { Lozenge } from "@/components/zaturno/lozenge"
import { apiErrorMessage } from "@/lib/api"
import { CONNECTION_STATUS_LABELS, type ConnectionStatus } from "../../google-ads/constants"
import type { GoogleAccountDto, GoogleConnectionDto } from "../../google-ads/types"
import { useDisconnectGoogle, useRefreshGoogleAccounts, useSelectGoogleAccounts } from "../../hooks/useGoogleAds"
import { formatWhen } from "../conversions/ConversionStatus"

const APPEARANCE = { ativa: "success", reconectar: "warning", revogada: "neutral" } as const satisfies Record<ConnectionStatus, string>

function accountNotes(account: GoogleAccountDto): string {
    return [
        account.gerenciadora && "Conta gerenciadora",
        account.teste && "Conta de teste",
        !account.acompanhamentoAtivo && "Sem acompanhamento de conversões",
        account.conversoesEmOutraConta && "As ações são administradas pela conta gerenciadora",
        !account.gerenciadora && !account.autoTagging && "Codificação automática desligada: os anúncios não enviam o identificador do clique",
        !account.termosAceitos && "Termos de dados do cliente pendentes",
    ]
        .filter(Boolean)
        .join(" · ")
}

/** Escolha das contas. Remonta a cada versão da conexão: nunca salva por cima de outra pessoa. */
function Accounts({ connection, canConfigure }: { connection: GoogleConnectionDto; canConfigure: boolean }) {
    const saved = connection.contas.filter((item) => item.selecionada).map((item) => item.id)
    const [chosen, setChosen] = useState<readonly string[]>(saved)
    const select = useSelectGoogleAccounts()
    const dirty = chosen.length !== saved.length || chosen.some((id) => !saved.includes(id))
    if (connection.contas.length === 0) return <p className="text-sm text-subtle">Nenhuma conta do Google Ads encontrada. Confira se a conta Google conectada tem acesso e atualize.</p>
    return (
        <div className="space-y-3">
            <ul className="max-h-80 space-y-3 overflow-y-auto" aria-label={`Contas de ${connection.rotulo}`}>
                {connection.contas.map((account) => (
                    <li key={account.id}>
                        <Checkbox
                            label={account.nome}
                            helperText={accountNotes(account) || undefined}
                            checked={chosen.includes(account.id)}
                            disabled={!canConfigure || select.isPending || connection.situacao !== "ativa"}
                            onCheckedChange={(checked) => setChosen((current) => (checked === true ? [...current, account.id] : current.filter((id) => id !== account.id)))}
                        />
                    </li>
                ))}
            </ul>
            {canConfigure && dirty && (
                <Button
                    type="button"
                    size="sm"
                    appearance="primary"
                    isLoading={select.isPending}
                    onClick={() => select.mutate({ id: connection.id, versao: connection.versao, contas: [...chosen] }, { onSuccess: () => toast.success("Contas salvas"), onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível salvar as contas.")) })}
                >
                    Salvar contas
                </Button>
            )}
        </div>
    )
}

/** Uma conta Google autorizada: situação, contas usadas e ações disponíveis. */
export function ConnectionCard({ connection, canConfigure, onReconnect, reconnecting }: { connection: GoogleConnectionDto; canConfigure: boolean; onReconnect: () => void; reconnecting: boolean }) {
    const [disconnecting, setDisconnecting] = useState(false)
    const refresh = useRefreshGoogleAccounts()
    const disconnect = useDisconnectGoogle()
    const active = connection.situacao === "ativa"
    return (
        <article className="space-y-4 rounded-xl border p-4" aria-label={connection.rotulo}>
            <header className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                    <h3 className="flex flex-wrap items-center gap-2 text-body font-bold">
                        {connection.rotulo}
                        <Lozenge appearance={APPEARANCE[connection.situacao]}>{CONNECTION_STATUS_LABELS[connection.situacao]}</Lozenge>
                    </h3>
                    <p className="text-xs text-subtle">
                        {connection.acoes.length} {connection.acoes.length === 1 ? "ação de conversão disponível" : "ações de conversão disponíveis"}
                        {connection.atualizadaEm && ` · contas lidas em ${formatWhen(connection.atualizadaEm)}`}
                    </p>
                </div>
                {canConfigure && (
                    <div className="flex flex-wrap gap-2">
                        {active ? (
                            <Button type="button" size="sm" isLoading={refresh.isPending} onClick={() => refresh.mutate(connection.id, { onSuccess: () => toast.success("Contas atualizadas"), onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível atualizar as contas.")) })}>
                                Atualizar contas
                            </Button>
                        ) : (
                            <Button type="button" size="sm" appearance="primary" isLoading={reconnecting} onClick={onReconnect}>
                                Reconectar
                            </Button>
                        )}
                        {connection.situacao !== "revogada" && (
                            <Button type="button" size="sm" onClick={() => setDisconnecting(true)}>
                                Desconectar
                            </Button>
                        )}
                    </div>
                )}
            </header>
            {connection.situacao === "reconectar" && <Alert appearance="warning">O Google não aceita mais esta autorização. Os envios ficam parados até alguém reconectar.</Alert>}
            <Accounts key={connection.versao} connection={connection} canConfigure={canConfigure} />
            {active && connection.contas.some((item) => item.selecionada) && connection.acoes.length === 0 && (
                <Alert appearance="information">Nenhuma ação de importação de cliques ativa nestas contas. Crie no Google Ads uma ação de conversão do tipo Importação › Cliques e atualize as contas. O Google pede de 4 a 6 horas até ela receber conversões.</Alert>
            )}
            {disconnecting && (
                <ConfirmDialog
                    open
                    onOpenChange={(open) => !open && setDisconnecting(false)}
                    title={`Desconectar “${connection.rotulo}”?`}
                    description="Os vínculos desta conexão param de enviar na hora. O histórico continua, e reconectar a mesma conta Google recupera os vínculos."
                    confirmLabel="Desconectar"
                    onConfirm={async () => {
                        const { concessaoMantida } = await disconnect.mutateAsync(connection.id)
                        toast.success("Conta desconectada", concessaoMantida ? { description: "A permissão continua registrada no Google. Para removê-la também lá, abra as conexões da sua Conta Google." } : undefined)
                        setDisconnecting(false)
                    }}
                />
            )}
        </article>
    )
}
