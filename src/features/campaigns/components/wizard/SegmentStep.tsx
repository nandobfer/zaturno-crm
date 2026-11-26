"use client"

import { Controller, useFormContext, useWatch } from "react-hook-form"
import { FileSpreadsheet, IdCard, SlidersHorizontal, Target } from "lucide-react"
import { TextArea } from "@/components/zaturno/textarea"
import { TextField } from "@/components/zaturno/text-field"
import { useCompanyBranches } from "@/features/companies/hooks/useCompanyDirectory"
import type { CampaignData, CampaignInput } from "../../schemas"
import type { AudiencePreviewDto, CampaignListItemDto } from "../../types"
import { useCampaigns, DEFAULT_CAMPAIGN_FILTERS } from "../../hooks/useCampaigns"
import { REGRAS_MAX } from "../../constants"
import { AudienceListField } from "./AudienceListField"
import { BranchSelector } from "./BranchSelector"
import { GoalsField } from "./GoalsField"
import { SegmentFilters } from "./SegmentFilters"
import { issueFor, type WizardIssue } from "../../utils/wizard-issues"
import { StepSection } from "./StepSection"
import { useClassificadorStatus } from "@/features/classificador/hooks/useClassificador"
import { campaignHasProducts, campaignProducts } from "../../utils/campaign-products"
import { useReadyAudiences } from "../../hooks/useAudienceExtras"
import { ReadyAudiences } from "./segment/ReadyAudiences"
import type { FilterTextOptions } from "../../utils/segment-filters"

const OBJETIVO_MAX = 500

interface SegmentStepProps {
    readOnly: boolean
    /** Trava por campo (alteração de campanha em andamento, #293); sem ela, vale `readOnly` para todos. */
    locked?: (field: string) => boolean
    campaignId: string | null
    /** Prévia do público: "Em risco", histórico de compras, contagens e carteira (#197). */
    preview?: AudiencePreviewDto
    /** Nomes para os resumos dos grupos de filtros. */
    names?: FilterTextOptions
    /** Pendências marcadas na etapa (mesma fonte do stepper); valem até o formulário validar o campo. */
    issues?: readonly WizardIssue[]
}

type GoalErrors = Array<{ valor?: { message?: string } } | undefined>

/** Erros das metas a partir das pendências (`metas.N.valor`), no formato do `GoalsField`. */
function goalErrorsFrom(issues: readonly WizardIssue[]): GoalErrors | undefined {
    const list: GoalErrors = []
    for (const issue of issues) {
        const match = /^metas\.(\d+)\.valor/.exec(issue.field)
        if (match && !list[Number(match[1])]) list[Number(match[1])] = { valor: { message: issue.message } }
    }
    return list.length ? list : undefined
}

const Section = StepSection

/** Etapa 1: identificação (nome, objetivo, regras), metas, públicos prontos, filtros em grupos (filiais em Localização) e lista do público. O público aparece ao lado. */
export function SegmentStep({ readOnly, locked, campaignId, preview, names, issues = [] }: SegmentStepProps) {
    const { register, control, formState, setValue } = useFormContext<CampaignInput, unknown, CampaignData>()
    const isLocked = locked ?? (() => readOnly)
    const segmentLocked = isLocked("segmento")
    const branches = useCompanyBranches("campaigns")
    const campaigns = useCampaigns(DEFAULT_CAMPAIGN_FILTERS)
    const previous: CampaignListItemDto[] = (campaigns.data ?? []).filter((item) => item.id !== campaignId && item.status !== "rascunho")
    const classificador = useClassificadorStatus().data ?? null
    const oferta = useWatch({ control, name: "oferta" })
    const offerId = useWatch({ control, name: "offerId" })
    const hasProducts = campaignHasProducts(oferta, offerId)
    const filiais = useWatch({ control, name: "segmento.filiais" })
    const lista = useWatch({ control, name: "segmento.lista" })
    const publicoPronto = useWatch({ control, name: "segmento.publicoPronto" }) ?? null
    const ready = useReadyAudiences({ filiais, lista }, campaignProducts(oferta, offerId), !segmentLocked)
    const dirty = { shouldDirty: true } as const
    const setPreset = (filtros: CampaignInput["segmento"]["filtros"], pronto: CampaignInput["segmento"]["publicoPronto"]) => {
        setValue("segmento.filtros", filtros, dirty)
        setValue("segmento.publicoPronto", pronto, dirty)
    }
    const branchSummary = filiais === "todas" ? "Todas as filiais" : `${filiais.length.toLocaleString("pt-BR")} ${filiais.length === 1 ? "filial" : "filiais"}`
    const errors = formState.errors
    const goalErrors = (errors.metas as unknown as GoalErrors | undefined) ?? goalErrorsFrom(issues)
    const nomeError = errors.nome?.message ?? issueFor(issues, "nome")
    const objetivoError = errors.objetivo?.message ?? issueFor(issues, "objetivo")
    const regrasError = errors.regras?.message ?? issueFor(issues, "regras")

    return (
        <div className="space-y-6">
            <Section icon={IdCard} title="Identificação">
                <div data-field="nome">
                    <TextField id="campaign-nome" label="Nome da campanha" isRequired {...register("nome")} disabled={isLocked("nome")} placeholder="Ex.: Pneus agrícolas — safra 2026" error={nomeError} />
                </div>
                <div data-field="objetivo">
                    <TextArea id="campaign-objetivo" label="Objetivo" rows={3} maxLength={OBJETIVO_MAX} showCount {...register("objetivo")} disabled={isLocked("objetivo")} placeholder="O que a campanha deve alcançar" error={objetivoError} />
                </div>
                <div data-field="regras">
                    <TextArea
                        id="campaign-regras"
                        label="Regras da campanha"
                        rows={4}
                        maxLength={REGRAS_MAX}
                        showCount
                        {...register("regras")}
                        disabled={isLocked("regras")}
                        placeholder="Prazos, limites, condições de pagamento, brindes… O vendedor consulta as regras no atendimento."
                        error={regrasError}
                    />
                </div>
            </Section>
            <Section icon={Target} title="Metas" description="Escolha as metas da campanha e informe o valor de cada uma. O acompanhamento mostra meta × realizado.">
                <Controller control={control} name="metas" render={({ field }) => <GoalsField value={field.value ?? []} onChange={field.onChange} disabled={isLocked("metas")} errors={goalErrors} />} />
            </Section>
            {!segmentLocked && (
                <ReadyAudiences
                    items={ready.data}
                    loading={ready.isLoading}
                    selectedId={publicoPronto?.id ?? null}
                    selectedName={publicoPronto?.nome ?? null}
                    onApply={(item) => setPreset(item.filtros, { id: item.id, nome: item.nome })}
                    onClear={() => setPreset({}, null)}
                />
            )}
            <Section icon={SlidersHorizontal} title="Filtros" description="Os grupos se somam (E). Dentro de um filtro, as opções marcadas valem qualquer uma (OU).">
                <Controller
                    control={control}
                    name="segmento.filtros"
                    render={({ field }) => (
                        <SegmentFilters
                            value={field.value}
                            onChange={(next) => {
                                field.onChange(next)
                                // Mexer em qualquer filtro desfaz o público pronto: o painel passa a "Personalizado".
                                if (publicoPronto) setValue("segmento.publicoPronto", null, dirty)
                            }}
                            previousCampaigns={previous}
                            preview={preview}
                            classificador={classificador}
                            hasProducts={hasProducts}
                            names={names}
                            branches={{
                                summary: branchSummary,
                                node: (
                                    <div className="space-y-1.5">
                                        <span className="text-sm font-medium leading-none">Filiais</span>
                                        <Controller
                                            control={control}
                                            name="segmento.filiais"
                                            render={({ field: filiaisField }) => <BranchSelector value={filiaisField.value} onChange={filiaisField.onChange} branches={branches.data} loading={branches.isLoading} disabled={segmentLocked} />}
                                        />
                                        <p className="text-xs text-muted-foreground">Clientes das filiais escolhidas (limitado às filiais do seu escopo).</p>
                                    </div>
                                ),
                            }}
                            disabled={segmentLocked}
                        />
                    )}
                />
            </Section>
            <Section icon={FileSpreadsheet} title="Clientes específicos" description="Importe uma planilha com o CNPJ/CPF dos clientes que a campanha deve acionar.">
                <Controller control={control} name="segmento.lista" render={({ field }) => <AudienceListField value={field.value} onChange={(next) => field.onChange(next)} disabled={segmentLocked} />} />
            </Section>
        </div>
    )
}
