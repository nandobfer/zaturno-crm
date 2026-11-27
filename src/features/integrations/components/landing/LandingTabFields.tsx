"use client"

import { FORM_GRID } from "@/components/crm/form-grid"
import { LANDING_LIMITS } from "@/features/landing/constants"
import { LandingAgentFields } from "./LandingAgentFields"
import { LandingAgentsHighlightField } from "./LandingAgentsHighlightField"
import { LandingFeaturesField } from "./LandingFeaturesField"
import { LandingHighlightsField } from "./LandingHighlightsField"
import { LandingSectionsField } from "./LandingSectionsField"
import { LandingStepsField } from "./LandingStepsField"
import { LandingTextField as Field } from "./LandingTextField"
import { agentOfTab, type LandingFormApi, type LandingTab } from "./landing-form"

const { label, title, text, seoTitle, seoDescription } = LANDING_LIMITS

/** Campos de cada aba do rascunho. */
export function LandingTabFields({ form, tab, disabled }: { form: LandingFormApi; tab: LandingTab; disabled?: boolean }) {
    const props = { form, disabled }
    const agent = agentOfTab(tab)
    if (agent) return <LandingAgentFields key={agent} agent={agent} {...props} />
    switch (tab) {
        case "secoes":
            return <LandingSectionsField {...props} />
        case "destaque":
            return <LandingAgentsHighlightField {...props} />
        case "inicio":
            return (
                <div className="flex flex-col gap-300">
                    <Field {...props} name="conteudo.inicio.chamada" label="Sobretítulo" maxLength={title} />
                    <div className={FORM_GRID}>
                        <Field {...props} name="conteudo.inicio.titulo" label="Título" maxLength={title} />
                        <Field {...props} name="conteudo.inicio.destaque" label="Trecho em destaque (no neon)" maxLength={title} helperText="Aparece logo depois do título." />
                    </div>
                    <Field {...props} name="conteudo.inicio.subtitulo" label="Subtítulo" maxLength={text} multiline />
                    <LandingHighlightsField {...props} />
                </div>
            )
        case "recursos":
            return (
                <div className="flex flex-col gap-300">
                    <div className={FORM_GRID}>
                        <Field {...props} name="conteudo.recursos.rotuloMenu" label="Nome no menu do topo" maxLength={label} />
                        <Field {...props} name="conteudo.recursos.chamada" label="Sobretítulo" maxLength={title} />
                    </div>
                    <Field {...props} name="conteudo.recursos.titulo" label="Título" maxLength={title} />
                    <Field {...props} name="conteudo.recursos.descricao" label="Descrição" maxLength={text} multiline />
                    <LandingFeaturesField {...props} />
                </div>
            )
        case "passos":
            return (
                <div className="flex flex-col gap-300">
                    <div className={FORM_GRID}>
                        <Field {...props} name="conteudo.passos.rotuloMenu" label="Nome no menu do topo" maxLength={label} />
                        <Field {...props} name="conteudo.passos.chamada" label="Sobretítulo" maxLength={title} />
                    </div>
                    <Field {...props} name="conteudo.passos.titulo" label="Título" maxLength={title} />
                    <LandingStepsField {...props} />
                </div>
            )
        case "planos":
            return (
                <div className="flex flex-col gap-300">
                    <div className={FORM_GRID}>
                        <Field {...props} name="conteudo.planos.rotuloMenu" label="Nome no menu do topo" maxLength={label} />
                        <Field {...props} name="conteudo.planos.chamada" label="Sobretítulo" maxLength={title} />
                    </div>
                    <Field {...props} name="conteudo.planos.titulo" label="Título" maxLength={title} />
                    <Field {...props} name="conteudo.planos.descricao" label="Descrição" maxLength={text} multiline />
                    <Field {...props} name="conteudo.planos.rotuloDestaque" label="Selo do plano em destaque" maxLength={label} helperText="Os planos, preços e benefícios ficam na integração Planos." />
                </div>
            )
        case "convite":
            return (
                <div className="flex flex-col gap-300">
                    <Field {...props} name="conteudo.convite.titulo" label="Título" maxLength={title} />
                    <Field {...props} name="conteudo.convite.texto" label="Texto" maxLength={text} multiline />
                </div>
            )
        case "rodape":
            return <Field {...props} name="conteudo.rodape.frase" label="Frase do rodapé" maxLength={text} multiline />
        case "botoes":
            return (
                <div className="flex flex-col gap-300">
                    <p className="text-body-small text-subtle">Só o texto muda: para onde cada botão leva continua o mesmo.</p>
                    <div className={FORM_GRID}>
                        <Field {...props} name="conteudo.botoes.testarAgora" label="Testar (sem sessão)" maxLength={label} helperText="Leva ao cadastro (ou à entrada, com o cadastro fechado)." />
                        <Field {...props} name="conteudo.botoes.entrar" label="Entrar (sem sessão)" maxLength={label} helperText="Leva à entrada." />
                        <Field {...props} name="conteudo.botoes.acessarMeusCrms" label="Acessar (com sessão)" maxLength={label} helperText="Leva ao início do app." />
                    </div>
                </div>
            )
        case "seo":
            return (
                <div className="flex flex-col gap-300">
                    <Field {...props} name="conteudo.seo.titulo" label="Título nos buscadores" maxLength={seoTitle} />
                    <Field {...props} name="conteudo.seo.descricao" label="Descrição nos buscadores" maxLength={seoDescription} multiline />
                </div>
            )
    }
}
