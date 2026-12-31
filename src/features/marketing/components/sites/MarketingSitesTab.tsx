"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Globe } from "lucide-react"
import { toast } from "sonner"
import { ErrorState } from "@/components/feedback/ErrorState"
import { listItem } from "@/components/motion/presets"
import { Alert } from "@/components/zaturno/alert"
import { Button } from "@/components/zaturno/button"
import { Card } from "@/components/zaturno/card"
import { ConfirmDialog } from "@/components/zaturno/confirm-dialog"
import { EmptyState } from "@/components/zaturno/empty-state"
import { Skeleton } from "@/components/zaturno/skeleton"
import { apiErrorMessage } from "@/lib/api"
import { guideTarget } from "@/features/guides/catalog/targets"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { useMarketingSites, useUpdateButton, useUpdateForm, useUpdateSite } from "../../hooks/useMarketingSites"
import type { MarketingFormDto, MarketingSiteDto, WhatsAppButtonDto } from "../../sites/types"
import { CredentialDialog } from "./CredentialDialog"
import { FormDialog } from "./FormDialog"
import { FormTestDialog } from "./FormTestDialog"
import { InstallDialog } from "./InstallDialog"
import { PendingDialog } from "./PendingDialog"
import { SiteCard } from "./SiteCard"
import { SiteDialog } from "./SiteDialog"
import { WhatsAppButtonDialog } from "./WhatsAppButtonDialog"
import { WhatsAppButtonTestDialog } from "./WhatsAppButtonTestDialog"

type Opened =
    | { kind: "site"; siteId: string | null }
    | { kind: "toggle" | "install" | "credential" | "pending"; siteId: string }
    | { kind: "form"; siteId: string; formId: string | null }
    | { kind: "form-toggle" | "form-test"; siteId: string; formId: string }
    | { kind: "button"; siteId: string; buttonId: string | null }
    | { kind: "button-toggle" | "button-test"; siteId: string; buttonId: string }

/** Pausar ou ativar um site ou um formulário. */
function ToggleDialog({ site, form, onClose }: { site: MarketingSiteDto; form: MarketingFormDto | null; onClose: () => void }) {
    const updateSite = useUpdateSite()
    const updateForm = useUpdateForm()
    const target = form ?? site
    const consequence = target.ativo
        ? "Os envios feitos enquanto estiver pausado são recusados e não são recuperados depois."
        : form
          ? "Os envios confirmados deste formulário passam a criar oportunidades no funil, se o site também estiver ativo."
          : "Os formulários ativos deste site passam a receber envios reais."
    return (
        <ConfirmDialog
            open
            onOpenChange={(open) => !open && onClose()}
            title={`${target.ativo ? "Pausar" : "Ativar"} “${target.nome}”?`}
            description={consequence}
            confirmLabel={target.ativo ? "Pausar recebimento" : "Ativar recebimento"}
            appearance={target.ativo ? "danger" : "primary"}
            errorMessage="Não foi possível salvar. Confira o cadastro e tente de novo."
            onConfirm={async () => {
                if (form) await updateForm.mutateAsync({ siteId: site.id, id: form.id, versao: form.versao, ativo: !form.ativo })
                else await updateSite.mutateAsync({ id: site.id, versao: site.versao, ativo: !site.ativo })
                toast.success(target.ativo ? "Recebimento pausado" : "Recebimento ativado")
                onClose()
            }}
        />
    )
}

/** Pausar ou ativar um botão de WhatsApp. O link do site funciona nos dois casos. */
function ButtonToggleDialog({ site, button, onClose }: { site: MarketingSiteDto; button: WhatsAppButtonDto; onClose: () => void }) {
    const update = useUpdateButton()
    return (
        <ConfirmDialog
            open
            onOpenChange={(open) => !open && onClose()}
            title={`${button.ativo ? "Pausar" : "Ativar"} “${button.nome}”?`}
            description={button.ativo ? "O link do site continua funcionando, mas as novas conversas chegam sem a campanha de origem." : "As mensagens de visitantes que autorizaram passam a levar uma referência, se o site também estiver ativo."}
            confirmLabel={button.ativo ? "Pausar botão" : "Ativar botão"}
            appearance={button.ativo ? "danger" : "primary"}
            errorMessage="Não foi possível salvar. Confira o número de destino e tente de novo."
            onConfirm={async () => {
                await update.mutateAsync({ siteId: site.id, id: button.id, versao: button.versao, ativo: !button.ativo })
                toast.success(button.ativo ? "Botão pausado" : "Botão ativado")
                onClose()
            }}
        />
    )
}

/** Configurações › Marketing › Sites e formulários (ZC-94). */
export function MarketingSitesTab() {
    const query = useMarketingSites()
    const { can } = usePermissions()
    const [opened, setOpened] = useState<Opened | null>(null)
    const canConfigure = can("marketing.configure")
    const close = () => setOpened(null)

    if (query.isLoading) {
        return (
            <div className="space-y-3" aria-busy="true">
                <Skeleton shape="rect" height="3rem" />
                <Skeleton shape="rect" height="12rem" />
            </div>
        )
    }
    if (query.isError || !query.data) return <ErrorState title="Não foi possível carregar os sites" description={apiErrorMessage(query.error, "Tente novamente.")} onRetry={() => void query.refetch()} />
    const { data } = query
    // Sempre a versão atual: a lista muda por baixo do diálogo quando chega um evento.
    const site = opened ? (data.sites.find((item) => item.id === opened.siteId) ?? null) : null
    const form = opened && "formId" in opened ? (site?.formularios.find((item) => item.id === opened.formId) ?? null) : null
    const button = opened && "buttonId" in opened ? (site?.botoes.find((item) => item.id === opened.buttonId) ?? null) : null
    const create = (label: string) => (
        <Button type="button" appearance="primary" iconBefore="plus" onClick={() => setOpened({ kind: "site", siteId: null })} {...guideTarget("marketing.site-novo")}>
            {label}
        </Button>
    )

    return (
        <div className="space-y-4">
            {data.ativacaoIndisponivel ? <Alert appearance="warning">{data.ativacaoIndisponivel}</Alert> : data.origemIndisponivel && <Alert appearance="information">{data.origemIndisponivel}</Alert>}
            <Card icon={<Globe />} title="Sites" description="Receba no funil os formulários dos seus sites e saiba de qual campanha veio cada contato, inclusive pelo WhatsApp." actions={canConfigure && data.sites.length > 0 ? create("Novo site") : undefined} {...guideTarget("marketing.sites")}>
                {data.sites.length === 0 ? (
                    <EmptyState icon="globe" title="Nenhum site cadastrado" description={canConfigure ? "Cadastre o site, instale o script e escolha os formulários." : "Quem configura o Marketing da empresa pode cadastrar os sites."} action={canConfigure ? create("Cadastrar primeiro site") : undefined} />
                ) : (
                    <ul className="space-y-4" aria-label="Sites">
                        <AnimatePresence mode="popLayout" initial={false}>
                            {data.sites.map((item) => (
                                <motion.li key={item.id} variants={listItem} initial="hidden" animate="visible" exit="exit">
                                    <SiteCard
                                        site={item}
                                        canConfigure={canConfigure}
                                        actions={{
                                            onEdit: () => setOpened({ kind: "site", siteId: item.id }),
                                            onToggle: () => setOpened({ kind: "toggle", siteId: item.id }),
                                            onInstall: () => setOpened({ kind: "install", siteId: item.id }),
                                            onCredential: () => setOpened({ kind: "credential", siteId: item.id }),
                                            onPending: () => setOpened({ kind: "pending", siteId: item.id }),
                                            onForm: (target) => setOpened({ kind: "form", siteId: item.id, formId: target?.id ?? null }),
                                            onFormToggle: (target) => setOpened({ kind: "form-toggle", siteId: item.id, formId: target.id }),
                                            onFormTest: (target) => setOpened({ kind: "form-test", siteId: item.id, formId: target.id }),
                                            onButton: (target) => setOpened({ kind: "button", siteId: item.id, buttonId: target?.id ?? null }),
                                            onButtonToggle: (target) => setOpened({ kind: "button-toggle", siteId: item.id, buttonId: target.id }),
                                            onButtonTest: (target) => setOpened({ kind: "button-test", siteId: item.id, buttonId: target.id }),
                                        }}
                                    />
                                </motion.li>
                            ))}
                        </AnimatePresence>
                    </ul>
                )}
            </Card>
            {opened?.kind === "site" && <SiteDialog site={site} onClose={close} />}
            {site && opened?.kind === "form" && <FormDialog site={site} item={form} onClose={close} />}
            {site && opened?.kind === "toggle" && <ToggleDialog site={site} form={null} onClose={close} />}
            {site && form && opened?.kind === "form-toggle" && <ToggleDialog site={site} form={form} onClose={close} />}
            {site && form && opened?.kind === "form-test" && <FormTestDialog site={site} item={form} onClose={close} />}
            {site && opened?.kind === "button" && <WhatsAppButtonDialog site={site} item={button} onClose={close} />}
            {site && button && opened?.kind === "button-toggle" && <ButtonToggleDialog site={site} button={button} onClose={close} />}
            {site && button && opened?.kind === "button-test" && <WhatsAppButtonTestDialog site={site} item={button} onClose={close} />}
            {site && opened?.kind === "install" && <InstallDialog site={site} data={data} onClose={close} />}
            {site && opened?.kind === "credential" && <CredentialDialog site={site} onClose={close} />}
            {site && opened?.kind === "pending" && <PendingDialog site={site} onClose={close} />}
        </div>
    )
}
