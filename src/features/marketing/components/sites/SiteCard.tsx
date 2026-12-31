"use client"

import { Alert } from "@/components/zaturno/alert"
import { Button } from "@/components/zaturno/button"
import { Lozenge, type StatusAppearance } from "@/components/zaturno/lozenge"
import { formatDateTime } from "@/features/funnel/utils/lead-table-columns"
import { SITE_STATUS_HINTS, SITE_STATUS_LABELS, type SiteStatus } from "../../sites/constants"
import type { MarketingFormDto, MarketingSiteDto } from "../../sites/types"
import { WhatsAppButtonList, type WhatsAppButtonActions } from "./WhatsAppButtonList"

const APPEARANCE: Record<SiteStatus, StatusAppearance> = { aguardando_instalacao: "neutral", script_detectado: "information", aguardando_formulario: "information", recebendo: "success", whatsapp: "success", atencao: "warning", pausado: "neutral" }
const when = (value: string | null) => (value ? formatDateTime(value) : "Nunca")

export interface SiteCardActions extends WhatsAppButtonActions {
    onEdit: () => void
    onToggle: () => void
    onInstall: () => void
    onCredential: () => void
    onPending: () => void
    onForm: (form: MarketingFormDto | null) => void
    onFormToggle: (form: MarketingFormDto) => void
    onFormTest: (form: MarketingFormDto) => void
}

function FormRow({ form, canConfigure, actions }: { form: MarketingFormDto; canConfigure: boolean; actions: SiteCardActions }) {
    return (
        <li className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3" aria-label={form.nome}>
            <div className="min-w-0 space-y-1 text-sm">
                <p className="flex flex-wrap items-center gap-2 font-medium">
                    {form.nome}
                    <Lozenge appearance={form.ativo ? "success" : "neutral"}>{form.ativo ? "Ativo" : "Pausado"}</Lozenge>
                </p>
                <p className="wrap-anywhere text-xs text-subtle">
                    {[form.identificador, form.filialNome, form.etapaNome, `último envio: ${when(form.ultimaSubmissaoEm)}`].filter(Boolean).join(" · ")}
                </p>
                {form.problema && <p className="text-xs text-warning">{form.problema}</p>}
            </div>
            {canConfigure && (
                <div className="flex flex-wrap gap-2">
                    <Button type="button" size="sm" aria-label={`Testar ${form.nome}`} onClick={() => actions.onFormTest(form)}>
                        Testar
                    </Button>
                    <Button type="button" size="sm" aria-label={`Editar ${form.nome}`} onClick={() => actions.onForm(form)}>
                        Editar
                    </Button>
                    <Button type="button" size="sm" aria-label={`${form.ativo ? "Pausar" : "Ativar"} ${form.nome}`} onClick={() => actions.onFormToggle(form)}>
                        {form.ativo ? "Pausar" : "Ativar"}
                    </Button>
                </div>
            )}
        </li>
    )
}

/** Um site: situação, diagnóstico, formulários, botões de WhatsApp e ações. */
export function SiteCard({ site, canConfigure, actions }: { site: MarketingSiteDto; canConfigure: boolean; actions: SiteCardActions }) {
    return (
        <article className="space-y-4 rounded-xl border p-4" aria-label={site.nome}>
            <header className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                    <h3 className="flex flex-wrap items-center gap-2 text-body font-bold">
                        {site.nome}
                        <Lozenge appearance={APPEARANCE[site.situacao]}>{SITE_STATUS_LABELS[site.situacao]}</Lozenge>
                    </h3>
                    <p className="wrap-anywhere text-xs text-subtle">{site.origens.join(" · ")}</p>
                    <p className="text-sm text-subtle">{SITE_STATUS_HINTS[site.situacao]}</p>
                </div>
                {canConfigure && (
                    <div className="flex flex-wrap gap-2">
                        <Button type="button" size="sm" onClick={actions.onInstall}>
                            Instalar
                        </Button>
                        <Button type="button" size="sm" onClick={actions.onCredential}>
                            Credencial
                        </Button>
                        <Button type="button" size="sm" aria-label={`Editar ${site.nome}`} onClick={actions.onEdit}>
                            Editar
                        </Button>
                        <Button type="button" size="sm" appearance={site.ativo ? "default" : "primary"} aria-label={`${site.ativo ? "Pausar" : "Ativar"} ${site.nome}`} onClick={actions.onToggle}>
                            {site.ativo ? "Pausar" : "Ativar"}
                        </Button>
                    </div>
                )}
            </header>
            {site.problema && (
                <Alert appearance="warning">
                    <strong>{site.problema.titulo}</strong> ({formatDateTime(site.problema.em)}). {site.problema.orientacao}
                </Alert>
            )}
            <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-3">
                <div>
                    <dt className="text-xs text-subtle">Última comunicação do script</dt>
                    <dd>{when(site.ultimaComunicacaoEm)}</dd>
                </div>
                <div>
                    <dt className="text-xs text-subtle">Último envio recebido</dt>
                    <dd>{when(site.ultimaSubmissaoEm)}</dd>
                </div>
                <div>
                    <dt className="text-xs text-subtle">Recebimentos com pendência</dt>
                    <dd>
                        {site.pendencias > 0 ? (
                            <Button type="button" appearance="link" size="sm" className="px-0" onClick={actions.onPending}>
                                {`Ver ${site.pendencias}`}
                            </Button>
                        ) : (
                            "Nenhum"
                        )}
                    </dd>
                </div>
            </dl>
            <section className="space-y-2" aria-label={`Formulários de ${site.nome}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-sm font-bold">Formulários ({site.formularios.length})</h4>
                    {canConfigure && (
                        <Button type="button" size="sm" iconBefore="plus" onClick={() => actions.onForm(null)}>
                            Novo formulário
                        </Button>
                    )}
                </div>
                {site.formularios.length === 0 ? (
                    <p className="text-sm text-subtle">Nenhum formulário cadastrado.</p>
                ) : (
                    <ul className="space-y-2">
                        {site.formularios.map((form) => (
                            <FormRow key={form.id} form={form} canConfigure={canConfigure} actions={actions} />
                        ))}
                    </ul>
                )}
            </section>
            <WhatsAppButtonList site={site} canConfigure={canConfigure} actions={actions} />
        </article>
    )
}
