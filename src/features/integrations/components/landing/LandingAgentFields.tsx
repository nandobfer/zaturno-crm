"use client"

import type { ReactNode } from "react"
import type { FieldPath } from "react-hook-form"
import { FORM_GRID } from "@/components/crm/form-grid"
import { agentPagePath, type LandingAgentId } from "@/features/landing/agents"
import { LANDING_LIMITS } from "@/features/landing/constants"
import { AssistantDemoFields } from "./agent-demo-fields/AssistantDemoFields"
import { AttendantDemoFields } from "./agent-demo-fields/AttendantDemoFields"
import { ClassifierDemoFields } from "./agent-demo-fields/ClassifierDemoFields"
import { ProspectorDemoFields } from "./agent-demo-fields/ProspectorDemoFields"
import { LandingFeaturesField } from "./LandingFeaturesField"
import { LandingHighlightsField } from "./LandingHighlightsField"
import { LandingStepsField } from "./LandingStepsField"
import { LandingTextField as Field } from "./LandingTextField"
import type { LandingForm, LandingFormApi } from "./landing-form"

const { label, title, text, seoTitle, seoDescription } = LANDING_LIMITS

/** Grupo rotulado de uma parte da página do agente. */
function Group({ legend, children }: { legend: string; children: ReactNode }) {
    return (
        <fieldset className="flex flex-col gap-300 border-t border-default pt-300 first:border-t-0 first:pt-0">
            <legend className="float-left w-full pb-150 text-heading-xsmall text-default">{legend}</legend>
            {children}
        </fieldset>
    )
}

function DemoFields({ agent, form, disabled }: { agent: LandingAgentId; form: LandingFormApi; disabled?: boolean }) {
    const props = { form, disabled }
    if (agent === "atendente") return <AttendantDemoFields {...props} />
    if (agent === "classificador") return <ClassifierDemoFields {...props} />
    if (agent === "assistente") return <AssistantDemoFields {...props} />
    return <ProspectorDemoFields {...props} />
}

/**
 * Aba de uma página de agente (ZC-58): buscadores, nome no menu, início, demonstração (com o roteiro de cada agente),
 * como funciona, recursos e convite final. Os botões e o rodapé são os da landing.
 */
export function LandingAgentFields({ agent, form, disabled }: { agent: LandingAgentId; form: LandingFormApi; disabled?: boolean }) {
    const props = { form, disabled }
    const base = `conteudo.agentes.${agent}` as const
    const at = (path: string) => `${base}.${path}` as FieldPath<LandingForm>
    return (
        <div className="flex flex-col gap-400">
            <p className="text-body-small text-subtle">
                Textos da página <span className="font-medium text-default">{agentPagePath(agent)}</span>. Os botões e o rodapé são os mesmos da página de apresentação.
            </p>
            <Group legend="Buscadores e menu">
                <Field {...props} name={at("seo.titulo")} label="Título nos buscadores" maxLength={seoTitle} />
                <Field {...props} name={at("seo.descricao")} label="Descrição nos buscadores" maxLength={seoDescription} multiline />
                <Field {...props} name={at("rotuloMenu")} label="Nome no menu Agentes e no rodapé" maxLength={label} />
            </Group>
            <Group legend="Início">
                <Field {...props} name={at("inicio.chamada")} label="Sobretítulo" maxLength={title} />
                <div className={FORM_GRID}>
                    <Field {...props} name={at("inicio.titulo")} label="Título" maxLength={title} />
                    <Field {...props} name={at("inicio.destaque")} label="Trecho em destaque (no neon)" maxLength={title} helperText="Aparece logo depois do título." />
                </div>
                <Field {...props} name={at("inicio.subtitulo")} label="Subtítulo" maxLength={text} multiline />
                <LandingHighlightsField {...props} name={`${base}.inicio.destaques`} />
            </Group>
            <Group legend="Demonstração">
                <div className={FORM_GRID}>
                    <Field {...props} name={at("demonstracao.rotuloMenu")} label="Nome no menu do topo" maxLength={label} />
                    <Field {...props} name={at("demonstracao.chamada")} label="Sobretítulo" maxLength={title} />
                </div>
                <Field {...props} name={at("demonstracao.titulo")} label="Título" maxLength={title} />
                <Field {...props} name={at("demonstracao.descricao")} label="Legenda da demonstração" maxLength={text} multiline />
                <DemoFields agent={agent} {...props} />
            </Group>
            <Group legend="Como funciona">
                <div className={FORM_GRID}>
                    <Field {...props} name={at("passos.rotuloMenu")} label="Nome no menu do topo" maxLength={label} />
                    <Field {...props} name={at("passos.chamada")} label="Sobretítulo" maxLength={title} />
                </div>
                <Field {...props} name={at("passos.titulo")} label="Título" maxLength={title} />
                <LandingStepsField {...props} name={`${base}.passos.itens`} withIcon />
            </Group>
            <Group legend="Recursos">
                <div className={FORM_GRID}>
                    <Field {...props} name={at("recursos.rotuloMenu")} label="Nome no menu do topo" maxLength={label} />
                    <Field {...props} name={at("recursos.chamada")} label="Sobretítulo" maxLength={title} />
                </div>
                <Field {...props} name={at("recursos.titulo")} label="Título" maxLength={title} />
                <Field {...props} name={at("recursos.descricao")} label="Descrição" maxLength={text} multiline />
                <LandingFeaturesField {...props} name={`${base}.recursos.itens`} />
            </Group>
            <Group legend="Convite final">
                <Field {...props} name={at("convite.titulo")} label="Título" maxLength={title} />
                <Field {...props} name={at("convite.texto")} label="Texto" maxLength={text} multiline />
            </Group>
        </div>
    )
}
