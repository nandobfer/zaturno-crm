"use client"

import { Controller, useFormContext } from "react-hook-form"
import { Field } from "@/components/crm/field"
import { TextArea } from "@/components/zaturno/textarea"
import { TextField } from "@/components/zaturno/text-field"
import { MoneyInput } from "@/components/crm/money-input"
import { FormToggleCard } from "@/components/crm/toggle-card"
import { FORM_GRID, FORM_GRID_3 } from "@/components/crm/form-grid"
import type { ProductFormValues } from "./product-form-resolver"

/** Dados gerais do produto (mesmo schema Zod da API). */
export function ProductGeneralFields({ disabled }: { disabled?: boolean }) {
    const {
        register,
        control,
        formState: { errors },
    } = useFormContext<ProductFormValues>()

    return (
        <div className="flex flex-col gap-4">
            <div className={FORM_GRID}>
                <TextField id="product-nome" label="Nome" error={errors.nome?.message} {...register("nome")} disabled={disabled} placeholder="Ex.: Pneu 295/80R22.5" />
                <TextField id="product-categoria" label="Categoria" error={errors.categoria?.message} {...register("categoria")} disabled={disabled} placeholder="Ex.: Pneus de carga" />
            </div>
            <div className={FORM_GRID_3}>
                <TextField
                    id="product-sku"
                    label="SKU"
                    error={errors.sku?.message}
                    {...register("sku", {
                        setValueAs: (value: string) => value.toUpperCase(),
                    })}
                    disabled={disabled}
                    placeholder="Código do produto"
                    inputClassName="font-mono uppercase"
                />
                <TextField id="product-unidade" label="Unidade" error={errors.unidade?.message} {...register("unidade")} disabled={disabled} placeholder="un, cx, kg, L…" />
                <Field id="product-preco" label="Preço à vista · todas as UFs" error={errors.preco?.message} hint="Preço por UF e parcelados na aba Preços. R$ 0,00 = grátis.">
                    <Controller
                        control={control}
                        name="preco"
                        render={({ field }) => <MoneyInput id="product-preco" ref={field.ref} allowEmpty value={field.value} onChange={field.onChange} onBlur={field.onBlur} disabled={disabled} placeholder="Sem preço" />}
                    />
                </Field>
            </div>
            <TextArea id="product-descricao" label="Descrição" error={errors.descricao?.message} rows={4} {...register("descricao")} disabled={disabled} placeholder="Características, aplicação, diferenciais" />
            <FormToggleCard
                name="ativo"
                control={control}
                id="product-ativo"
                label="Produto ativo"
                description="Desligado, o produto não entra em novas ofertas nem em cotações."
                disabled={disabled}
            />
        </div>
    )
}
