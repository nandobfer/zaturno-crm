"use client"

import { AnimatePresence, motion } from "framer-motion"
import { Clock, Info, Megaphone } from "lucide-react"
import { toast } from "sonner"
import { ErrorState } from "@/components/feedback/ErrorState"
import { ToggleCard } from "@/components/crm/toggle-card"
import { Alert } from "@/components/zaturno/alert"
import { Card } from "@/components/zaturno/card"
import { Skeleton } from "@/components/zaturno/skeleton"
import { apiErrorMessage } from "@/lib/api"
import { guideTarget } from "@/features/guides/catalog/targets"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { CONSENT_PURPOSE_LABELS, RETENTION_FIELDS, RETENTION_HINTS, RETENTION_LABELS } from "../../constants"
import { useMarketingSettings, useSaveMarketingSettings } from "../../hooks/useMarketing"
import type { MarketingSettingsDto } from "../../types"
import { MarketingPurposesForm } from "./MarketingPurposesForm"

const reveal = { initial: { opacity: 0, height: 0 }, animate: { opacity: 1, height: "auto" }, exit: { opacity: 0, height: 0 }, transition: { duration: 0.2 } }

/** Configurações › Marketing › Geral (ZC-93): ativação, finalidades e textos; os prazos são globais e aparecem só para leitura. */
export function MarketingGeneralTab() {
    const settings = useMarketingSettings()
    const { can } = usePermissions()
    if (settings.isLoading) {
        return (
            <div className="space-y-3" aria-busy="true">
                <Skeleton shape="rect" height="6rem" />
                <Skeleton shape="rect" height="16rem" />
            </div>
        )
    }
    if (settings.isError || !settings.data) return <ErrorState title="Não foi possível carregar o Marketing" description={apiErrorMessage(settings.error, "Tente novamente.")} onRetry={() => void settings.refetch()} />
    const canConfigure = can("marketing.configure")
    return (
        <div className="space-y-4">
            <ActivationCard data={settings.data} canConfigure={canConfigure} />
            {/* A versão remonta o formulário depois de salvar ou de uma alteração feita por outra pessoa. */}
            <MarketingPurposesForm key={settings.data.versao} data={settings.data} canConfigure={canConfigure} />
            <TermsCard data={settings.data} />
            <LimitsCard shared={settings.data.numerosCompartilhados} />
        </div>
    )
}

function ActivationCard({ data, canConfigure }: { data: MarketingSettingsDto; canConfigure: boolean }) {
    const save = useSaveMarketingSettings()
    const missing = data.finalidades.filter((purpose) => !data.textos[purpose])
    const reason = data.plano.available
        ? data.finalidades.length === 0
            ? "Para ligar, habilite ao menos uma finalidade e salve."
            : missing.length > 0
              ? `Para ligar, escreva e salve o texto de: ${missing.map((purpose) => CONSENT_PURPOSE_LABELS[purpose]).join(", ")}.`
              : null
        : data.plano.reason
    // Desligar é sempre possível; a pendência só trava ligar.
    const blocked = !data.ativo && reason !== null
    const toggle = (ativo: boolean) =>
        save.mutate(
            { versao: data.versao, ativo },
            {
                onSuccess: () => toast.success(ativo ? "Marketing ligado" : "Marketing desligado"),
                onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível alterar o Marketing.")),
            },
        )
    return (
        <Card icon={<Megaphone />} title="Marketing" {...guideTarget("marketing.ativo")}>
            <div className="space-y-3">
                <ToggleCard
                    id="marketing-ativo"
                    label="Origem publicitária dos leads"
                    description="Registra de qual anúncio ou publicação veio cada contato autorizado. O atendimento funciona do mesmo jeito com o Marketing desligado."
                    checked={save.isPending && save.variables?.ativo !== undefined ? save.variables.ativo : data.ativo}
                    onCheckedChange={toggle}
                    disabled={!canConfigure || save.isPending || blocked}
                    onLabel="Ligado"
                    offLabel="Desligado"
                />
                <AnimatePresence initial={false}>
                    {reason && (
                        <motion.div key="reason" {...reveal} className="overflow-hidden">
                            <Alert appearance="warning">{reason}</Alert>
                        </motion.div>
                    )}
                </AnimatePresence>
            </div>
        </Card>
    )
}

function TermsCard({ data }: { data: MarketingSettingsDto }) {
    return (
        <Card icon={<Clock />} title="Prazos" description="Iguais para todas as empresas, definidos pela administração da plataforma.">
            <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {RETENTION_FIELDS.map((field) => (
                    <div key={field} className="rounded-lg border p-3">
                        <dt className="text-xs text-muted-foreground">{RETENTION_LABELS[field]}</dt>
                        <dd className="text-sm font-medium tabular-nums">{data.prazos[field].toLocaleString("pt-BR")} dias</dd>
                        <dd className="text-xs text-muted-foreground">{RETENTION_HINTS[field]}</dd>
                    </div>
                ))}
            </dl>
        </Card>
    )
}

function LimitsCard({ shared }: { shared: number }) {
    return (
        <Card icon={<Info />} title="O que a origem mostra">
            <div className="space-y-3 text-sm">
                <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
                    <li>No WhatsApp, só mensagens recebidas pela Meta API trazem a origem. Mensagens do WhatsApp Web, histórico importado e envios pelo celular não contam.</li>
                    <li>No site, a origem vem dos links de campanha abertos depois da autorização do visitante.</li>
                    <li>Sem autorização válida, a conversa mostra só o tipo e o título do anúncio, e o lead aparece com origem restrita.</li>
                    <li>Uma autorização nova vale dali em diante: o que chegou antes não é recuperado.</li>
                    <li>A Meta não informa o nome da campanha nem do conjunto em toda mensagem. O que não vem fica em branco.</li>
                </ul>
                {shared > 0 && (
                    <Alert appearance="information">
                        {shared === 1 ? "1 número desta empresa também atende outra empresa" : `${shared} números desta empresa também atendem outras empresas`}. Os anúncios que chegam por ele{shared === 1 ? "" : "s"} aparecem como “Anunciante não confirmado”.
                    </Alert>
                )}
            </div>
        </Card>
    )
}
