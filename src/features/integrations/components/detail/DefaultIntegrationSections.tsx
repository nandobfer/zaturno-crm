"use client"

import type { Dispatch, SetStateAction } from "react"
import type { IntegrationDef, PublicFieldValue } from "@/lib/integrations/catalog"
import type { IntegrationDetailDto } from "../../types"
import { SystemApiTokensCard } from "../crm-api/SystemApiTokensCard"
import { SignupSettingsCard } from "../auth/SignupSettingsCard"
import { MetaWebhookCard } from "../meta/MetaWebhookCard"
import { ThemeSettingsCard } from "../tema/ThemeSettingsCard"
import { LegalTermsCard } from "../termos/LegalTermsCard"
import { LandingPageCard } from "../landing/LandingPageCard"
import { GuidesCard } from "../guides/GuidesCard"
import { PlansSettingsCard } from "../planos/PlansSettingsCard"
import { PaymentsSettingsCard } from "../pagamentos/PaymentsSettingsCard"
import { ApiDocsCard } from "./ApiDocsCard"
import { CronJobsCard } from "./CronJobsCard"
import { DetailActions } from "./DetailActions"
import type { Draft } from "./draft"
import { GeneralCard } from "./GeneralCard"
import { PublicFieldsCard } from "./PublicFieldsCard"
import { SecretFieldsCard } from "./SecretFieldsCard"

export interface DefaultIntegrationSectionsProps {
    def: IntegrationDef
    data: IntegrationDetailDto
    draft: Draft
    setDraft: Dispatch<SetStateAction<Draft>>
    dirty: boolean
    readOnly: boolean
    pending: boolean
    canRunCrons: boolean
    onUndo: () => void
    onExplore: () => void
}

/**
 * Seções de configuração de uma integração (abaixo do cabeçalho): Geral, Documentação da API,
 * campos, segredos, rotinas e ações. Usadas pela página padrão e pela aba "Geral" do Storage S3.
 */
export function DefaultIntegrationSections({ def, data, draft, setDraft, dirty, readOnly, pending, canRunCrons, onUndo, onExplore }: DefaultIntegrationSectionsProps) {
    const setPublic = (key: string, value: PublicFieldValue | "") =>
        setDraft((prev) => ({ ...prev, publicValues: { ...prev.publicValues, [key]: value } }))

    const secretFields = def.secretFields.filter((field) => !field.managed)
    const regularFields = def.publicFields.filter((field) => field.kind !== "cron-jobs")
    const jobsField = def.publicFields.find((field) => field.kind === "cron-jobs")

    return (
        <>
            <GeneralCard draft={draft} setDraft={setDraft} readOnly={readOnly} />

            {/* Sem chave de explorar (ex.: Tema), não há API para documentar. */}
            {def.exploreKey && <ApiDocsCard data={data} draft={draft} setDraft={setDraft} dirty={dirty} readOnly={readOnly} onExplore={onExplore} />}

            {def.id === "crm_api" && <SystemApiTokensCard />}

            {def.id === "auth" && <SignupSettingsCard />}

            {def.id === "meta" && <MetaWebhookCard />}
            {def.id === "tema" && <ThemeSettingsCard />}
            {def.id === "planos" && <PlansSettingsCard />}
            {def.id === "termos" && <LegalTermsCard />}
            {def.id === "landing" && <LandingPageCard />}
            {def.id === "guides" && <GuidesCard />}
            {def.id === "pagamentos" && <PaymentsSettingsCard />}

            {regularFields.length > 0 && (
                <PublicFieldsCard fields={regularFields} data={data} publicValues={draft.publicValues} setPublic={setPublic} readOnly={readOnly} />
            )}

            {secretFields.length > 0 && <SecretFieldsCard fields={secretFields} data={data} draft={draft} setDraft={setDraft} readOnly={readOnly} />}

            {jobsField && (
                <CronJobsCard
                    field={jobsField}
                    data={data}
                    publicValues={draft.publicValues}
                    setPublic={setPublic}
                    readOnly={readOnly}
                    canRun={canRunCrons}
                />
            )}

            {!readOnly && <DetailActions dirty={dirty} pending={pending} onUndo={onUndo} />}
        </>
    )
}
