"use client"

import { Activity, FlaskConical, KeyRound, Pause, Pencil, Play, ShieldCheck, Unplug } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/zaturno/button"
import { Lozenge } from "@/components/zaturno/lozenge"
import { apiErrorMessage } from "@/lib/api"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { WEB_CHECK_LABELS, WEB_CONNECTION_MODE_LABELS, type WebConnectionMode } from "../../conversions/destinations/meta-web/constants"
import type { MetaWebConnectionDto } from "../../conversions/destinations/meta-web/types"
import { useVerifyMetaWeb } from "../../hooks/useMetaWeb"
import { formatWhen } from "../conversions/ConversionStatus"
import { ConnectionChecks, ConnectionPending, Fact } from "../meta/ConnectionParts"
import type { MetaWebAction } from "./MetaWebTab"

const MODE = { simulacao: "information", transmissao: "success", pausado: "neutral", revogado: "neutral" } as const satisfies Record<WebConnectionMode, string>
const suffix = (ativo: boolean) => (ativo ? "" : " (desativado)")

export function MetaWebCard({ connection, onAction }: { connection: MetaWebConnectionDto; onAction: (action: MetaWebAction) => void }) {
    const { verificacao, atencao, modo, sites, mapeamentos, pixel } = connection
    return (
        <article className="space-y-3 rounded-lg border p-4" aria-label={connection.nome}>
            <div className="flex flex-wrap items-start justify-between gap-2">
                <h3 className="min-w-0 text-sm font-semibold wrap-anywhere">{connection.nome}</h3>
                {atencao ? <Lozenge appearance="danger">Requer atenção</Lozenge> : <Lozenge appearance={MODE[modo]}>{WEB_CONNECTION_MODE_LABELS[modo]}</Lozenge>}
            </div>
            <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
                <Fact label="Conta de anúncios">{connection.contaAnuncios}</Fact>
                <Fact label="Empresa na Meta">{connection.empresaMetaId}</Fact>
                <Fact label="Conjunto de dados">{connection.datasetId}</Fact>
                <Fact label="Credencial publicitária">{connection.credencialConfigurada ? `Definida em ${formatWhen(connection.credencialEm)}` : "Não definida"}</Fact>
                <Fact label="Sites">{sites.length === 0 ? "Nenhum: só eventos do CRM" : sites.map((site) => `${site.nome}${suffix(site.ativo)}`).join("; ")}</Fact>
                <Fact label="Leads sem site de origem">{connection.semSite ? "Recebe os resultados" : "Não recebe"}</Fact>
                <Fact label="Pixel do site">{pixel.modo === "existente" ? pixel.pixelId : "Não usa"}</Fact>
                <Fact label="Eventos">{mapeamentos.length === 0 ? "Nenhum evento ligado" : mapeamentos.map((item) => `${item.eventoNome} → ${item.eventoMeta}${suffix(item.ativo)}`).join("; ")}</Fact>
                {connection.ultimoTeste && <Fact label="Último teste">{formatWhen(connection.ultimoTeste.em)}</Fact>}
            </dl>
            {verificacao && <ConnectionChecks em={verificacao.em} items={verificacao.itens.map((item) => ({ label: WEB_CHECK_LABELS[item.chave], resultado: item.resultado }))} />}
            <ConnectionPending items={connection.pendencias} transmitting={modo === "transmissao"} />
            <Actions connection={connection} onAction={onAction} />
        </article>
    )
}

function Actions({ connection, onAction }: { connection: MetaWebConnectionDto; onAction: (action: MetaWebAction) => void }) {
    const { can } = usePermissions()
    const verify = useVerifyMetaWeb()
    const usable = connection.modo !== "revogado"
    const transmitting = connection.modo === "transmissao"
    const runVerify = () =>
        verify.mutate(connection.id, {
            onSuccess: (result) => (result.verificacao?.aprovada ? toast.success("Vínculo confirmado pela Meta") : toast.warning("A Meta não confirmou todos os itens")),
            onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível verificar o vínculo.")),
        })
    return (
        <div className="flex flex-wrap justify-end gap-1">
            {can("marketing.view") && (
                <Button type="button" size="sm" appearance="subtle" iconBefore={Activity} onClick={() => onAction("diagnostics")}>
                    Diagnóstico
                </Button>
            )}
            {usable && can("marketing.configure") && (
                <>
                    <Button type="button" size="sm" appearance="subtle" iconBefore={Pencil} onClick={() => onAction("edit")}>
                        Editar
                    </Button>
                    <Button type="button" size="sm" appearance="subtle" iconBefore={KeyRound} onClick={() => onAction("reconnect")}>
                        Reconectar
                    </Button>
                    <Button type="button" size="sm" appearance="subtle" iconBefore={Unplug} onClick={() => onAction("revoke")}>
                        Revogar
                    </Button>
                    <Button type="button" size="sm" appearance="subtle" iconBefore={ShieldCheck} isLoading={verify.isPending} onClick={runVerify}>
                        Verificar
                    </Button>
                </>
            )}
            {usable && can("marketing.manage_sends") && (
                <>
                    <Button type="button" size="sm" appearance="subtle" iconBefore={FlaskConical} disabled={!connection.verificacao?.aprovada || Boolean(connection.atencao)} onClick={() => onAction("test")}>
                        Testar
                    </Button>
                    <Button type="button" size="sm" iconBefore={transmitting ? Pause : Play} disabled={!transmitting && connection.pendencias.length > 0} onClick={() => onAction(transmitting ? "pause" : "activate")}>
                        {transmitting ? "Pausar" : "Ativar transmissão"}
                    </Button>
                </>
            )}
        </div>
    )
}
