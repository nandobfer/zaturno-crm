import { Schema } from "mongoose"

/** Prazos da situação de compra dos clientes, em meses (empresa e filial; regra em `features/clients/constants`). */
export const purchaseWindowSchema = new Schema(
    {
        ativoMeses: { type: Number, required: true, min: 1 },
        inativoMeses: { type: Number, required: true, min: 1 },
    },
    { _id: false },
)

/** Configuração das tags de perfil de compra da empresa (regra em `features/clients/constants`, `PurchaseProfile`). */
export const purchaseProfileSchema = new Schema(
    {
        compraFrequente: { ativo: { type: Boolean, required: true }, dias: { type: Number, required: true, min: 1 } },
        esfriando: { ativo: { type: Boolean, required: true } },
        novoCliente: { ativo: { type: Boolean, required: true }, dias: { type: Number, required: true, min: 1 } },
        toleranciaPct: { type: Number, required: true, min: 1 },
    },
    { _id: false },
)
