import { Types } from "mongoose"
import { recordAudit } from "@/lib/audit/record"
import { DomainError } from "@/lib/auth/company-route"
import { dbConnect } from "@/lib/db"
import { Company } from "@/lib/db/models/Company"
import { loggerFor } from "@/lib/logger"
import type { PaymentGateway } from "@/lib/payments/gateway"
import { isGatewayError } from "@/lib/payments/errors"
import { getPaymentsAvailability, requirePaymentGateway } from "@/lib/payments/resolve"
import { publishCompanyBillingChanged } from "@/features/company-plan/services/plan-events"
import { BILLING_ERROR_CODES, BILLING_MESSAGES } from "../constants"
import type { BillingData } from "../schemas"
import type { BillingDataDto } from "../types"
import { formatCellphone, formatCnpj, maskCnpj } from "../utils/cnpj"

/**
 * Dados de cobrança da empresa (ZC-23, D9/D10): pedidos na primeira compra e editáveis no Meu plano. A empresa é a
 * cliente pagante (um cliente do gateway por modo); o e-mail é o que recebe o código do portal do cliente. O CNPJ vai
 * mascarado para log e auditoria.
 */

interface StoredBillingData {
    razaoSocial: string
    cnpj: string
    email: string
    celular: string
    clientes?: Record<string, Record<string, string>>
}

type Actor = { userId: string; authId: string }

async function loadStored(companyId: string): Promise<StoredBillingData | null> {
    if (!Types.ObjectId.isValid(companyId)) return null
    await dbConnect()
    const company = await Company.findById(companyId).select("dadosCobranca").lean<{ dadosCobranca?: StoredBillingData | null }>()
    return company?.dadosCobranca ?? null
}

function toDto(data: StoredBillingData): BillingDataDto {
    return { razaoSocial: data.razaoSocial, cnpj: formatCnpj(data.cnpj), email: data.email, celular: formatCellphone(data.celular) }
}

export async function getBillingData(companyId: string): Promise<BillingDataDto | null> {
    const stored = await loadStored(companyId)
    return stored ? toDto(stored) : null
}

function masked(data: Pick<StoredBillingData, "razaoSocial" | "cnpj" | "email" | "celular"> | null) {
    return data ? { razaoSocial: data.razaoSocial, cnpj: maskCnpj(data.cnpj), email: data.email } : null
}

/** Grava os dados; com o pagamento disponível, atualiza também o cliente no gateway do modo em uso. */
export async function saveBillingData(companyId: string, input: BillingData, actor: Actor): Promise<BillingDataDto> {
    const before = await loadStored(companyId)
    const now = new Date()
    const next = {
        razaoSocial: input.razaoSocial,
        cnpj: input.cnpj,
        email: input.email.toLowerCase(),
        celular: input.celular,
        clientes: before?.clientes ?? {},
        atualizadoEm: now,
        atualizadoPor: actor.userId,
    }
    await Company.updateOne({ _id: companyId }, { $set: { dadosCobranca: next } })
    await recordAudit({
        companyId,
        userId: actor.userId,
        authId: actor.authId,
        entidade: "Empresa",
        entidadeId: companyId,
        acao: "ATUALIZAR",
        antes: { dadosCobranca: masked(before) },
        depois: { dadosCobranca: masked(next) },
    })
    if ((await getPaymentsAvailability()).disponivel) {
        try {
            const { gateway, settings } = await requirePaymentGateway()
            await ensureCompanyCustomer(companyId, gateway, settings.modo)
        } catch (error) {
            // O gateway fora do ar não impede salvar: o cliente é atualizado de novo no próximo checkout.
            loggerFor({ companyId, userId: actor.userId }).warn({ err: isGatewayError(error) ? error.describe() : error }, "[billing] Cliente do gateway não atualizado")
        }
    }
    void publishCompanyBillingChanged(companyId)
    return toDto(next)
}

/**
 * Cliente da empresa no gateway (upsert pelo CNPJ no próprio gateway). Sem os dados de cobrança, 409
 * `BILLING_DATA_REQUIRED` (o diálogo "Dados de cobrança" abre). Duas empresas com o mesmo CNPJ compartilham o cliente:
 * o vínculo com a empresa nunca vem do cliente.
 */
export async function ensureCompanyCustomer(companyId: string, gateway: PaymentGateway, modo: string): Promise<string> {
    const data = await loadStored(companyId)
    if (!data) throw new DomainError(409, BILLING_MESSAGES.billingDataRequired, BILLING_ERROR_CODES.billingDataRequired)
    const { customerId } = await gateway.ensureCustomer({ razaoSocial: data.razaoSocial, cnpj: data.cnpj, email: data.email, celular: data.celular })
    if (data.clientes?.[gateway.id]?.[modo] !== customerId) {
        await Company.updateOne({ _id: companyId }, { $set: { [`dadosCobranca.clientes.${gateway.id}.${modo}`]: customerId } })
    }
    return customerId
}

export async function hasBillingData(companyId: string): Promise<boolean> {
    return (await loadStored(companyId)) !== null
}
