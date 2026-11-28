"use client"

import { isCardManagedField, type PublicFieldValue } from "@nandobfer/integracoes"
import { ApiDocsCard, CronJobsCard, DetailActions, hasApiDocs, PublicFieldsCard, SecretFieldsCard, type IntegrationEditorFormProps } from "@nandobfer/integracoes/react"
import { SystemApiTokensCard } from "../crm-api/SystemApiTokensCard"
import { MetaWebhookCard } from "../meta/MetaWebhookCard"
import { ThemeSettingsCard } from "../tema/ThemeSettingsCard"
import { LegalTermsCard } from "../termos/LegalTermsCard"
import { LandingPageCard } from "../landing/LandingPageCard"
import { GuidesCard } from "../guides/GuidesCard"
import { PlansSettingsCard } from "../planos/PlansSettingsCard"
import { PaymentsSettingsCard } from "../pagamentos/PaymentsSettingsCard"
import { AuthMethodsCard } from "../auth/AuthMethodsCard"
import { ExaUsageCard } from "../exa/ExaUsageCard"

export type DefaultIntegrationSectionsProps = IntegrationEditorFormProps

/**
 * Seções de configuração de uma integração (abaixo do cabeçalho), com os cards da central `@nandobfer/integracoes`:
 * Documentação da API (só com chave de explorar), os cards próprios do CRM, campos, segredos, rotinas e ações. Usadas
 * pela página padrão do CRM e pela aba "Geral" das integrações em abas (Storage S3, Engramind, Meta).
 */
export function DefaultIntegrationSections({ def, data, draft, setDraft, dirty, readOnly, pending, capabilities, onUndo, onExplore }: DefaultIntegrationSectionsProps) {
    const setPublic = (key: string, value: PublicFieldValue | "") => setDraft((prev) => ({ ...prev, publicValues: { ...prev.publicValues, [key]: value } }))

    const secretFields = def.secretFields.filter((field) => !isCardManagedField(field))
    const regularFields = def.publicFields.filter((field) => field.kind !== "cron-jobs" && !field.group)
    const jobsField = def.publicFields.find((field) => field.kind === "cron-jobs")

    return (
        <>
            {/* Sem chave de explorar (ex.: Tema), não há API para documentar. */}
            {hasApiDocs(def) && <ApiDocsCard data={data} draft={draft} setDraft={setDraft} dirty={dirty} readOnly={readOnly} canExplore={capabilities.explore} onExplore={onExplore ?? (() => undefined)} />}

            {def.id === "auth" && <AuthMethodsCard data={data} draft={draft} />}
            {def.id === "exa" && <ExaUsageCard />}
            {def.id === "crm_api" && <SystemApiTokensCard />}
            {def.id === "meta" && <MetaWebhookCard />}
            {def.id === "tema" && <ThemeSettingsCard />}
            {def.id === "planos" && <PlansSettingsCard />}
            {def.id === "termos" && <LegalTermsCard />}
            {def.id === "landing" && <LandingPageCard />}
            {def.id === "guides" && <GuidesCard />}
            {def.id === "pagamentos" && <PaymentsSettingsCard />}

            {regularFields.length > 0 && <PublicFieldsCard fields={regularFields} data={data} publicValues={draft.publicValues} setPublic={setPublic} readOnly={readOnly} />}

            {secretFields.length > 0 && <SecretFieldsCard fields={secretFields} data={data} draft={draft} setDraft={setDraft} readOnly={readOnly} canReveal={capabilities.reveal} />}

            {jobsField && <CronJobsCard field={jobsField} data={data} publicValues={draft.publicValues} setPublic={setPublic} readOnly={readOnly} canRun={capabilities.run} />}

            {!readOnly && <DetailActions dirty={dirty} pending={pending} onUndo={onUndo} />}
        </>
    )
}
