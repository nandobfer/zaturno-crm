"use client"

import { useCallback, useMemo, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { useForm, useWatch, type FieldErrors, type FieldPath } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { toast } from "sonner"
import { CalendarClock, ClipboardCheck, MessageCircle, Tag, Users, type LucideIcon } from "lucide-react"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { useNavigationGuardRegistry } from "@/features/layout/components/NavigationGuardProvider"
import { campaignInputSchema, DEFAULT_CAMPAIGN, type CampaignData, type CampaignInput } from "../schemas"
import { campaignIssues, stepStatuses, type StepStatus, type WizardIssue } from "../utils/wizard-issues"
import type { CampaignDetailDto } from "../types"
import { useCampaignAction, useChangeAction, useSaveCampaign } from "./useCampaignActions"
import { changedKeys, changeIssues, changeOf } from "../utils/campaign-change"
import type { CampaignEditMode } from "../utils/lifecycle"
import { useCampaignTemplates } from "./useCampaignTemplates"
import type { WhatsAppTemplateDto } from "@/features/settings/types"

export const WIZARD_STEPS = [
    {
        id: "segmento",
        label: "Segmento",
        icon: Users,
        title: "Segmentação da base de clientes",
        description: "Dê um nome à campanha, registre as regras e as metas e escolha o público.",
        fields: ["nome", "objetivo", "regras", "metas", "segmento"],
    },
    { id: "oferta", label: "Oferta", icon: Tag, title: "O que a campanha divulga", description: "Escolha uma oferta, produtos avulsos ou siga sem oferta.", fields: ["oferta", "offerId"] },
    { id: "whatsapp", label: "WhatsApp", icon: MessageCircle, title: "Template e conta do WhatsApp", description: "Número de envio, template aprovado pela Meta e variáveis da mensagem.", fields: ["whatsappNumberId", "template"] },
    {
        id: "agenda",
        label: "Agenda",
        icon: CalendarClock,
        title: "Período da campanha e agenda de envio",
        description: "Quando a campanha vale, quando e em que ritmo enviar, e quem atende as respostas.",
        fields: ["periodo", "agenda", "alocacao"],
    },
    { id: "confirmar", label: "Confirmar", icon: ClipboardCheck, title: "Confirmação e envio para aprovação", description: "Confira o resumo antes de submeter.", fields: [] },
] as const satisfies ReadonlyArray<{ id: string; label: string; icon: LucideIcon; title: string; description: string; fields: ReadonlyArray<FieldPath<CampaignInput>> }>

export type WizardStepId = (typeof WIZARD_STEPS)[number]["id"]

export { offerPending, templatePending } from "../utils/wizard-issues"

/** Pendências agrupadas por etapa (mensagens), na ordem de `WIZARD_STEPS`. */
export function groupIssues(issues: readonly WizardIssue[]): WizardIssue[][] {
    return WIZARD_STEPS.map((step) => issues.filter((issue) => issue.step === step.id))
}

/**
 * Pendências calculadas o tempo todo a partir dos VALORES (mesmo schema da API) — ver
 * `utils/wizard-issues.ts`. Mensagens por etapa, na ordem de `WIZARD_STEPS`.
 */
export function pendingFromValues(values: unknown, templates?: readonly WhatsAppTemplateDto[]): string[][] {
    return groupIssues(campaignIssues(values, templates)).map((items) => [...new Set(items.map((issue) => issue.message))])
}

export function wizardDefaults(campaign: CampaignDetailDto | null, initialOfferId?: string | null): CampaignInput {
    if (campaign) return campaign.input
    return { ...DEFAULT_CAMPAIGN, offerId: initialOfferId && /^[a-f0-9]{24}$/i.test(initialOfferId) ? initialOfferId : null }
}

/** Primeira etapa que contém erro de validação (para levar o usuário até ele). */
export function firstStepWithError(errors: FieldErrors<CampaignInput>): number {
    const keys = Object.keys(errors)
    const index = WIZARD_STEPS.findIndex((step) => (step.fields as readonly string[]).some((field) => keys.includes(field)))
    return index === -1 ? 0 : index
}

interface UseCampaignWizardOptions {
    campaign: CampaignDetailDto | null
    initialOfferId?: string | null
    /** Somente leitura: sair de uma etapa não valida nem marca campos. */
    readOnly?: boolean
    /**
     * Como o assistente edita (#293): `completo` (padrão) salva a campanha; `alteracao` (campanha em
     * andamento) envia só os campos liberados para aprovação; `leitura` não edita.
     */
    mode?: CampaignEditMode
}

/** Campo a destacar depois de trocar de etapa (linha de "Antes de submeter"). */
export interface FocusTarget {
    field: string
    key: number
}

const ALL_STEP_IDS = WIZARD_STEPS.map((step) => step.id)

/**
 * Estado do assistente de 5 etapas: formulário (react-hook-form + o MESMO schema da API),
 * navegação com validação por etapa, "Salvar rascunho" em qualquer etapa e submissão.
 * Editar campanha AGENDADA a devolve para Rascunho: o salvamento pede confirmação antes.
 * `saveDraft(true)` é o "Salvar rascunho e sair" do aviso de alterações não salvas: não leva
 * à campanha recém-criada e devolve se salvou.
 */
export function useCampaignWizard({ campaign, initialOfferId, readOnly: readOnlyOption = false, mode: modeOption }: UseCampaignWizardOptions) {
    const mode: CampaignEditMode = modeOption ?? (readOnlyOption ? "leitura" : "completo")
    const readOnly = mode === "leitura"
    const slug = useCompanySlug()
    const router = useRouter()
    // `router.replace` depois de salvar tira antes a sentinela da proteção de alterações (ZC-59).
    const { settle } = useNavigationGuardRegistry()
    const form = useForm<CampaignInput, unknown, CampaignData>({
        resolver: zodResolver(campaignInputSchema),
        defaultValues: wizardDefaults(campaign, initialOfferId),
        mode: "onChange",
    })
    const [stepIndex, setStepIndex] = useState(0)
    // Campanha salva: todas as etapas já aparecem como concluídas ou com pendência.
    const [opened, setOpened] = useState<ReadonlySet<string>>(() => new Set(campaign ? ALL_STEP_IDS : [WIZARD_STEPS[0].id]))
    const [left, setLeft] = useState<ReadonlySet<string>>(() => new Set(campaign ? ALL_STEP_IDS : []))
    const [focus, setFocus] = useState<FocusTarget | null>(null)
    const [confirmingReturnToDraft, setConfirmingReturnToDraftState] = useState(false)
    const returnToDraftAnswer = useRef<((confirmed: boolean) => void) | null>(null)
    const save = useSaveCampaign()
    const action = useCampaignAction()
    const changeAction = useChangeAction()
    const campaignId = campaign?.id ?? null
    const isScheduled = campaign?.status === "agendada"
    const isAwaiting = campaign?.status === "aguardando_aprovacao"
    const changing = mode === "alteracao" && campaign !== null

    const clamp = (index: number) => Math.min(Math.max(index, 0), WIZARD_STEPS.length - 1)
    /**
     * Navegação livre entre as etapas (stepper, Próximo, Etapa anterior), como no Smart Desk. Sair de
     * uma etapa valida os campos dela (marcados em vermelho) sem impedir o avanço.
     */
    const goTo = useCallback(
        (index: number, field?: string) => {
            const target = clamp(index)
            const from = WIZARD_STEPS[stepIndex]!
            if (target !== stepIndex && !readOnly) {
                setLeft((current) => (current.has(from.id) ? current : new Set([...current, from.id])))
                if (from.fields.length) void form.trigger(from.fields as unknown as FieldPath<CampaignInput>[])
            }
            const to = WIZARD_STEPS[target]!.id
            setOpened((current) => (current.has(to) ? current : new Set([...current, to])))
            setFocus(field ? { field, key: Date.now() } : null)
            setStepIndex(target)
        },
        [form, readOnly, stepIndex],
    )
    const selectStep = useCallback((index: number) => goTo(index), [goTo])
    const next = useCallback(() => goTo(stepIndex + 1), [goTo, stepIndex])
    const back = useCallback(() => goTo(stepIndex - 1), [goTo, stepIndex])
    const values = useWatch({ control: form.control })
    const templates = useCampaignTemplates(values.whatsappNumberId ?? null)
    const issues = useMemo(() => {
        const all = campaignIssues(values, templates.data?.templates)
        // Alteração (#293): só as pendências dos campos liberados, com a data fim a partir de hoje.
        return changing && campaign ? changeIssues(all, values, campaign.status) : all
    }, [campaign, changing, values, templates.data])
    const original = useMemo(() => (campaign ? changeOf(campaign.input) : null), [campaign])
    /** Campos que a alteração muda (vazio = nada a enviar). */
    const changes = useMemo(() => (changing && original ? changedKeys(original, changeOf(values)) : []), [changing, original, values])
    const grouped = useMemo(() => groupIssues(issues), [issues])
    // Somente leitura: nada a corrigir, então nenhuma etapa aparece com pendência nem campo em vermelho.
    const pending = useMemo(
        () => grouped.map((items) => (readOnly ? [] : [...new Set(items.map((issue) => issue.message))])),
        [grouped, readOnly],
    )
    const complete = issues.length === 0
    const statuses = useMemo(
        () =>
            readOnly
                ? WIZARD_STEPS.map((step) => (step.id === "confirmar" ? "todo" : "done") as StepStatus)
                : stepStatuses({ steps: WIZARD_STEPS, current: stepIndex, opened, left, counts: pending.map((items) => items.length), neutral: ["confirmar"] }),
        [left, opened, pending, readOnly, stepIndex],
    )
    /** Pendências marcadas na etapa: só depois que a pessoa saiu dela ao menos uma vez (nunca em somente leitura). */
    const issuesFor = useCallback(
        (id: WizardStepId) => (!readOnly && left.has(id) ? issues.filter((issue) => issue.step === id) : []),
        [issues, left, readOnly],
    )

    const onInvalid = useCallback(
        (errors: FieldErrors<CampaignInput>) => {
            // Salvar/submeter inválido marca todas as etapas (os erros já estão no formulário).
            setLeft(new Set(ALL_STEP_IDS))
            setOpened(new Set(ALL_STEP_IDS))
            setStepIndex(firstStepWithError(errors))
            toast.error("Revise os campos destacados antes de salvar.")
        },
        [],
    )

    const persist = useCallback(
        async (data: CampaignData): Promise<CampaignDetailDto | null> => {
            try {
                return await save.mutateAsync({ id: campaignId, data })
            } catch {
                return null
            }
        },
        [campaignId, save],
    )

    const afterSave = useCallback(
        (saved: CampaignDetailDto, leaving = false) => {
            form.reset(saved.input)
            if (!campaignId && !leaving) settle(() => router.replace(`/${slug}/campanhas/${saved.id}`))
        },
        [campaignId, form, router, settle, slug],
    )

    const doSave = useCallback(
        async (leaving: boolean): Promise<boolean> => {
            let ok = false
            await form.handleSubmit(async (data) => {
                const saved = await persist(data)
                if (!saved) return
                toast.success(
                    isScheduled ? "Campanha salva e devolvida para rascunho. Submeta novamente para aprovação." : isAwaiting ? "Alterações salvas. A campanha continua aguardando aprovação." : "Rascunho salvo.",
                )
                afterSave(saved, leaving)
                // Em aprovação (#293): salvar volta para a revisão da campanha.
                if (isAwaiting && !leaving) settle(() => router.replace(`/${slug}/campanhas/${saved.id}`))
                ok = true
            }, onInvalid)()
            return ok
        },
        [afterSave, form, isAwaiting, isScheduled, onInvalid, persist, router, settle, slug],
    )

    /** Envia a alteração da campanha em andamento para aprovação (#293); `leaving` = "Enviar e sair" do aviso. */
    const sendChange = useCallback(
        async (leaving = false): Promise<boolean> => {
            if (!campaignId) return false
            let ok = false
            await form.handleSubmit(async (data) => {
                try {
                    await changeAction.mutateAsync({ id: campaignId, action: "submit", change: changeOf(data as CampaignInput) })
                } catch {
                    return
                }
                form.reset(data as CampaignInput)
                ok = true
                if (!leaving) settle(() => router.replace(`/${slug}/campanhas/${campaignId}`))
            }, onInvalid)()
            return ok
        },
        [campaignId, changeAction, form, onInvalid, router, settle, slug],
    )

    /** Campanha agendada: pergunta antes, porque salvar a devolve para Rascunho. */
    const askReturnToDraft = useCallback(
        () =>
            new Promise<boolean>((resolve) => {
                returnToDraftAnswer.current = resolve
                setConfirmingReturnToDraftState(true)
            }),
        [],
    )

    const saveDraft = useCallback(
        async (leaving = false): Promise<boolean> => {
            if (changing) return sendChange(leaving)
            if (isScheduled && !(await askReturnToDraft())) return false
            return doSave(leaving)
        },
        [askReturnToDraft, changing, doSave, isScheduled, sendChange],
    )

    const answerReturnToDraft = useCallback((confirmed: boolean) => {
        setConfirmingReturnToDraftState(false)
        returnToDraftAnswer.current?.(confirmed)
        returnToDraftAnswer.current = null
    }, [])
    const setConfirmingReturnToDraft = useCallback(
        (open: boolean) => {
            if (!open) answerReturnToDraft(false)
        },
        [answerReturnToDraft],
    )
    const confirmReturnToDraft = useCallback(() => answerReturnToDraft(true), [answerReturnToDraft])

    const submitForApproval = form.handleSubmit(async (data) => {
        const saved = await persist(data)
        if (!saved) return
        try {
            await action.mutateAsync({ id: saved.id, action: "submit" })
        } catch {
            afterSave(saved)
            return
        }
        settle(() => router.replace(`/${slug}/campanhas`))
    }, onInvalid)

    return {
        form,
        mode,
        readOnly,
        changes,
        sendChange: () => void sendChange(),
        sendingChange: changeAction.isPending,
        steps: WIZARD_STEPS,
        stepIndex,
        step: WIZARD_STEPS[stepIndex]!,
        goTo,
        selectStep,
        maxReachable: WIZARD_STEPS.length - 1,
        pending,
        issues,
        issuesFor,
        statuses,
        focus,
        complete,
        next,
        back,
        saveDraft,
        submitForApproval: () => void submitForApproval(),
        confirmingReturnToDraft,
        setConfirmingReturnToDraft,
        confirmReturnToDraft,
        saving: save.isPending,
        submitting: action.isPending,
        campaignId,
    }
}

export type CampaignWizardState = ReturnType<typeof useCampaignWizard>
