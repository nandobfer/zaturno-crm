import { z } from "zod"
import type { AuthContext } from "@/lib/auth/context"
import type { PermissionKey } from "@/lib/permissions/catalog"
import { costsQuerySchema, pricingSaveSchema, spendLimitInputSchema } from "@/features/whatsapp/costs/schemas"
import { customTool, McpToolError, routeTool, shapeOf, type McpToolDef } from "./define"

/**
 * Custos do WhatsApp (ZC-45): preços por mensagem da integração Meta (ferramentas `custom` sobre o mesmo serviço da tela,
 * porque rotas `/integrations/*` ficam fora das ferramentas de rota) e consumo/limites da empresa (rotas reais).
 */

const pricingService = () => import("@/features/whatsapp/costs/pricing-service")

function assertPricingAccess(auth: AuthContext, permission: PermissionKey): void {
    if (!auth.can(permission)) throw new McpToolError("O perfil desta pessoa não permite ver ou alterar os preços do WhatsApp.", "FORBIDDEN", 403)
}

const costsQuery = z.object(shapeOf(costsQuerySchema))

export const whatsappCustosTools: McpToolDef[] = [
    customTool({
        name: "whatsapp_precos_ler",
        title: "Preços por mensagem do WhatsApp",
        description:
            "Preços por mensagem da Meta no Brasil (R$), uma linha por categoria de cobrança (MARKETING, MARKETING_LITE, UTILITY, AUTHENTICATION, AUTHENTICATION_INTERNATIONAL, SERVICE, REFERRAL_CONVERSION e as desconhecidas vistas), com o valor que vale hoje (null = sem preço definido), a vigência, as próximas vigências, o histórico e a franquia grátis de serviço (franquia_servico, mensagens por número/mês).",
        dominio: "configuracoes",
        risco: "read",
        permissoes: ["integrations.meta.view"],
        input: z.object({}),
        execute: async (_input, { auth }) => {
            assertPricingAccess(auth, "integrations.meta.view")
            return (await pricingService()).getPricingTable()
        },
    }),
    customTool({
        name: "whatsapp_precos_salvar",
        title: "Salvar preços por mensagem do WhatsApp",
        description:
            "Grava novos preços por mensagem (R$, até 4 casas; null = sem preço definido; 0 é válido) ou a franquia grátis de serviço (item franquia_servico, inteiro), cada um com a vigência a partir de (aaaa-mm-dd). Nunca sobrescreve: mensagens anteriores à vigência continuam com o preço da época. Muda o custo estimado de todas as empresas.",
        dominio: "configuracoes",
        risco: "destructive",
        permissoes: ["integrations.meta.edit"],
        input: z.object(shapeOf(pricingSaveSchema)),
        execute: async (input, { auth }) => {
            assertPricingAccess(auth, "integrations.meta.edit")
            const parsed = pricingSaveSchema.safeParse(input)
            if (!parsed.success) throw new McpToolError(parsed.error.issues[0]?.message ?? "Preços inválidos", "VALIDATION_ERROR", 400)
            return (await pricingService()).savePricing(parsed.data, auth)
        },
    }),
    routeTool({
        name: "configuracoes_whatsapp_custos",
        title: "Custos do WhatsApp da empresa",
        description:
            "Custo estimado do WhatsApp da empresa no período (from/to ISO; padrão: últimos 30 dias) e por número (numero; vazio = todos): total, mensagens cobráveis, gratuitas e a confirmar pela Meta (texto livre sem cobrança informada), totais parciais sem preço, consumo por origem e por categoria, e o estado dos limites mensais (ciclo do plano, limites do plano, da empresa e dos números, percentual e o que vale ao atingir).",
        dominio: "configuracoes",
        risco: "read",
        permissoes: ["settings.whatsapp.costs.view"],
        input: costsQuery,
        method: "GET",
        path: "/[slug]/settings/whatsapp/costs",
        load: () => import("@/app/api/[slug]/settings/whatsapp/costs/route"),
    }),
    routeTool({
        name: "configuracoes_whatsapp_custo_real",
        title: "Custo real do WhatsApp na Meta",
        description:
            "Custo real cobrado pela Meta no período (from/to) e número (numero; vazio = todos), com o motivo quando não há valor (crédito de parceria, fora dos 12 meses, antes dos primeiros envios), os avisos, a data da consulta e a conciliação com o registro do Zaturno (custo e mensagens cobrados pela Meta fora do registro — antes do registro, por fora do Zaturno ou sem entrega confirmada —, mensagens estimadas como cobráveis que a Meta não cobrou e o custo real por categoria). Falha da Meta: COST_REPORT_UNAVAILABLE.",
        dominio: "configuracoes",
        risco: "read",
        permissoes: ["settings.whatsapp.costs.view"],
        input: costsQuery,
        method: "GET",
        path: "/[slug]/settings/whatsapp/costs/real",
        load: () => import("@/app/api/[slug]/settings/whatsapp/costs/real/route"),
    }),
    routeTool({
        name: "configuracoes_whatsapp_limite_definir",
        title: "Definir limite mensal de gasto com WhatsApp",
        description:
            "Define o limite mensal de gasto (R$, 2 decimais; null = sem limite) da empresa (escopo empresa) ou de um número (escopo numero + numeroId) e o que acontece ao atingir (so_avisar, pausar_campanhas, bloquear_templates, bloquear_todos). Pode bloquear envios. O limite do plano sempre bloqueia todos os envios.",
        dominio: "configuracoes",
        risco: "destructive",
        permissoes: ["settings.whatsapp.costs.edit"],
        input: z.object(shapeOf(spendLimitInputSchema)),
        method: "PUT",
        path: "/[slug]/settings/whatsapp/costs/limits",
        load: () => import("@/app/api/[slug]/settings/whatsapp/costs/limits/route"),
    }),
]
