"use client"

import { useFormContext, useWatch } from "react-hook-form"
import { TextField } from "@/components/zaturno/text-field"
import type { CampaignData, CampaignInput } from "../../schemas"
import { isCampaignNameShort } from "../../hooks/useCampaignLeaveGuard"

/**
 * Nome da campanha pedido no aviso de saída quando ainda não há nome válido (o rascunho precisa
 * de um). Escreve no mesmo campo `nome` do assistente, então a etapa Segmento mostra o mesmo valor.
 */
export function CampaignLeaveNameField({ disabled }: { disabled?: boolean }) {
    const { control, setValue } = useFormContext<CampaignInput, unknown, CampaignData>()
    const nome = useWatch({ control, name: "nome" }) ?? ""
    const short = isCampaignNameShort(nome)
    return (
        <TextField
            id="campaign-leave-nome"
            label="Nome da campanha"
            isRequired
            value={nome}
            onChange={(event) => setValue("nome", event.target.value, { shouldDirty: true, shouldValidate: true })}
            disabled={disabled}
            placeholder="Ex.: Pneus agrícolas — safra 2026"
            // Vazio, só a orientação; com texto curto demais, vira erro.
            helperText={short && nome.length === 0 ? "Informe ao menos 3 caracteres" : undefined}
            error={short && nome.length > 0 ? "Informe ao menos 3 caracteres" : undefined}
            autoFocus
        />
    )
}
