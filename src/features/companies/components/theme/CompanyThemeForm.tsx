"use client"

import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { Button } from "@/components/zaturno/button"
import { HelperMessage, Label } from "@/components/zaturno/field"
import { TextField } from "@/components/zaturno/text-field"
import { OptionTabs } from "@/components/crm/option-tabs"
import { COMPANY_DESCRIPTION_MAX, COMPANY_MENU_LABELS, COMPANY_MENUS } from "@/lib/companies/identity"
import { companyThemeSchema, type CompanyThemeInput } from "../../schemas"
import type { CompanyDto } from "../../types"
import type { CompanyApiTarget } from "../../hooks/useCompanies"
import { CompanyLogoField } from "../CompanyLogoField"
import { CompanyThemePreview } from "../CompanyThemePreview"
import { CompanyCoverField } from "./CompanyCoverField"
import { CompanyIconPicker } from "./CompanyIconPicker"

interface CompanyThemeFormProps {
    company: CompanyDto
    /** Rotas do logo e da capa: Administração (`/companies/{id}`) ou a própria empresa (`/{slug}/company`). */
    target: CompanyApiTarget
    readOnly: boolean
    saving: boolean
    /** Resolve `true` quando salvou: o formulário volta a "sem alterações" com os valores salvos. */
    onSubmit: (input: CompanyThemeInput) => Promise<boolean>
}

const themeDefaults = (company: CompanyDto): CompanyThemeInput => ({
    corPrimaria: company.corPrimaria,
    corSecundaria: company.corSecundaria,
    descricao: company.descricao,
    icone: company.icone,
    menu: company.menu,
})

const MENU_OPTIONS = COMPANY_MENUS.map((value) => ({
    value,
    label: COMPANY_MENU_LABELS[value],
}))

/**
 * Aba Tema da empresa (#189): cor da marca, fundo do menu, descrição e ícone salvos juntos; logo e
 * capa salvam na hora. A prévia (cartão do hub e moldura nos três temas) acompanha o que é digitado.
 */
export function CompanyThemeForm({ company, target, readOnly, saving, onSubmit }: CompanyThemeFormProps) {
    const form = useForm<CompanyThemeInput>({
        resolver: zodResolver(companyThemeSchema),
        defaultValues: themeDefaults(company),
        mode: "onChange",
    })
    const { register, watch, setValue, formState } = form
    const values = watch()
    const errors = formState.errors
    const changed = { shouldDirty: true, shouldValidate: true } as const

    // Salvou: os valores salvos viram o novo ponto de partida ("Salvar" e "Desfazer" voltam a desabilitar).
    const submit = form.handleSubmit(async (input) => {
        if (await onSubmit(input)) form.reset(input)
    })

    return (
        <form onSubmit={submit} className="flex flex-col gap-6" noValidate>
            {/* Os botões ficam fora desta grade: a prévia acompanha a rolagem só até o fim dos campos, sem cobrir "Salvar". */}
            <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
                <fieldset disabled={readOnly || saving} className="min-w-0 space-y-5">
                    <div className="flex flex-col gap-050">
                        {/* Rótulo visível do par (seletor + texto); o campo de texto leva o mesmo nome escondido. */}
                        <Label aria-hidden>Cor da marca</Label>
                        <div className="flex items-start gap-2">
                            <input
                                type="color"
                                aria-label="Escolher a cor da marca"
                                value={/^#[0-9a-f]{6}$/i.test(values.corPrimaria) ? values.corPrimaria : "#0B57C4"}
                                onChange={(event) => setValue("corPrimaria", event.target.value.toUpperCase(), changed)}
                                className="h-9 w-12 shrink-0 cursor-pointer rounded-md border border-input bg-transparent"
                            />
                            <TextField
                                id="corPrimaria"
                                label="Cor da marca"
                                isLabelHidden
                                className="min-w-0 flex-1"
                                helperText="Botões, links, item ativo e, se escolhido, o fundo do menu lateral."
                                error={errors.corPrimaria?.message}
                                {...register("corPrimaria")}
                            />
                        </div>
                    </div>

                    <div className="flex flex-col gap-050">
                        <Label id="menu-label">Fundo do menu lateral</Label>
                        <OptionTabs
                            options={MENU_OPTIONS}
                            value={values.menu}
                            onChange={(menu) => setValue("menu", menu, changed)}
                            aria-labelledby="menu-label"
                            disabled={readOnly || saving}
                        />
                        <HelperMessage>Vale para quem usa o tema Padrão. A barra superior é sempre neutra.</HelperMessage>
                    </div>

                    <div className="flex flex-col gap-050">
                        <TextField
                            id="descricao"
                            label="Descrição"
                            maxLength={COMPANY_DESCRIPTION_MAX}
                            placeholder="Opcional"
                            helperText="Aparece sob o nome no cartão do hub e no seletor de CRM."
                            error={errors.descricao?.message}
                            {...register("descricao")}
                        />
                        <p className="text-right text-body-small tabular-nums text-subtlest" aria-live="polite">
                            {values.descricao.length}/{COMPANY_DESCRIPTION_MAX}
                        </p>
                    </div>

                    <div className="flex flex-col gap-050">
                        <p className="text-heading-xsmall text-default">Logo</p>
                        <CompanyLogoField target={target} logoUrl={company.logoUrl} disabled={readOnly} />
                        <HelperMessage>Com logo, ele substitui o ícone no selo da barra superior, no cartão do hub e nas listas.</HelperMessage>
                    </div>

                    <div className="flex flex-col gap-050">
                        <Label id="icone-label">Ícone</Label>
                        <CompanyIconPicker
                            value={values.icone}
                            onChange={(icone) => setValue("icone", icone, changed)}
                            disabled={readOnly || saving}
                            aria-labelledby="icone-label"
                        />
                        <HelperMessage>Aparece quando a empresa não tem logo: no menu lateral, no seletor de CRM, no selo da barra e no cartão do hub.</HelperMessage>
                    </div>

                    <CompanyCoverField target={target} cover={company.capa} disabled={readOnly} />
                </fieldset>

                {/* Mais alta que a tela, a prévia rola por dentro: nada fica escondido. */}
                <div className="lg:sticky lg:top-0 lg:max-h-[calc(100dvh-10rem)] lg:self-start lg:overflow-y-auto lg:pr-1">
                    <CompanyThemePreview
                        nome={company.nome}
                        corPrimaria={values.corPrimaria}
                        logoUrl={company.logoUrl}
                        icone={values.icone}
                        descricao={values.descricao}
                        menu={values.menu}
                        capa={company.capa}
                    />
                </div>
            </div>

            {!readOnly && (
                <div className="flex justify-end gap-2 border-t border-default pt-4">
                    <Button disabled={!formState.isDirty || saving} onClick={() => form.reset(themeDefaults(company))}>
                        Desfazer
                    </Button>
                    <Button type="submit" appearance="primary" isLoading={saving} disabled={!formState.isDirty}>
                        Salvar
                    </Button>
                </div>
            )}
        </form>
    )
}
