import { Types } from "mongoose"
import type { IGoogleAccount, IGoogleAction, IMarketingGoogleConnection } from "@/lib/db/models/MarketingGoogleConnection"
import { GoogleApiError, listAccessibleCustomers, searchAds } from "../client"

/** Leitura das contas e das ações de importação de cliques (ZC-98). Só consulta: nada é alterado no Google Ads. */

interface ClientRow {
    customerClient: { id: string; descriptiveName?: string; manager?: boolean; testAccount?: boolean }
}
interface CustomerRow {
    customer: {
        autoTaggingEnabled?: boolean
        conversionTrackingSetting?: { googleAdsConversionCustomer?: string; acceptedCustomerDataTerms?: boolean; enhancedConversionsForLeadsEnabled?: boolean }
    }
}
interface ActionRow {
    conversionAction: { id: string; status?: string; type?: string; name?: string; countingType?: string; clickThroughLookbackWindowDays?: string | number; primaryForGoal?: boolean }
}

const CLIENTS = "SELECT customer_client.id, customer_client.descriptive_name, customer_client.manager, customer_client.test_account FROM customer_client WHERE customer_client.status = 'ENABLED'"
const SETTINGS =
    "SELECT customer.auto_tagging_enabled, customer.conversion_tracking_setting.google_ads_conversion_customer, customer.conversion_tracking_setting.accepted_customer_data_terms, customer.conversion_tracking_setting.enhanced_conversions_for_leads_enabled FROM customer LIMIT 1"
const ACTION_FIELDS = "SELECT conversion_action.id, conversion_action.status, conversion_action.type, conversion_action.name, conversion_action.counting_type, conversion_action.click_through_lookback_window_days, conversion_action.primary_for_goal FROM conversion_action WHERE"
const ACTIONS = `${ACTION_FIELDS} conversion_action.status = 'ENABLED' AND conversion_action.type = 'UPLOAD_CLICKS'`

const toAction = (action: ActionRow["conversionAction"], contaId: string, loginId: string, _id = new Types.ObjectId()): IGoogleAction => ({
    _id,
    acaoId: String(action.id),
    contaId,
    loginId,
    nome: action.name ?? "",
    janelaDias: Number(action.clickThroughLookbackWindowDays) || 30,
    umaPorClique: action.countingType === "ONE_PER_CLICK",
    primaria: action.primaryForGoal ?? false,
})

/** Conta que a credencial não consegue ler (cancelada, sem permissão) não impede as demais. */
async function tolerant<T>(run: Promise<T>): Promise<T | null> {
    return run.catch((error: unknown) => {
        if (error instanceof GoogleApiError && [400, 403, 404].includes(error.rejection.status)) return null
        throw error
    })
}

/** Todas as contas alcançadas, cada uma pelo primeiro caminho que funcionou; a escolha da pessoa é mantida. */
export async function discoverAccounts(token: string, previous: readonly IGoogleAccount[]): Promise<IGoogleAccount[]> {
    const known = new Map(previous.map((item) => [item.contaId, item]))
    const found = new Map<string, IGoogleAccount>()
    for (const root of await listAccessibleCustomers(token)) {
        const rows = await tolerant(searchAds<ClientRow>(token, root, root, CLIENTS))
        for (const { customerClient: client } of rows ?? []) {
            const id = String(client.id)
            const before = known.get(id)
            // O acesso direto vence o que passa por uma gerenciadora.
            if (found.has(id) && id !== root) continue
            found.set(id, {
                _id: before?._id ?? new Types.ObjectId(),
                contaId: id,
                nome: client.descriptiveName ?? "",
                gerenciadora: client.manager ?? false,
                teste: client.testAccount ?? false,
                loginId: root,
                conversaoContaId: before?.conversaoContaId ?? null,
                autoTagging: before?.autoTagging ?? false,
                termosAceitos: before?.termosAceitos ?? false,
                eclAtivo: before?.eclAtivo ?? false,
                selecionada: before?.selecionada ?? false,
            })
        }
    }
    return [...found.values()].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))
}

/** Configuração de conversão e ações das contas escolhidas. A dona das ações pode ser a gerenciadora. */
export async function discoverActions(token: string, accounts: readonly IGoogleAccount[], previous: readonly IGoogleAction[]): Promise<{ contas: IGoogleAccount[]; acoes: IGoogleAction[] }> {
    const known = new Map(previous.map((item) => [`${item.contaId}:${item.acaoId}`, item._id]))
    const actions = new Map<string, IGoogleAction>()
    const contas: IGoogleAccount[] = []
    for (const account of accounts) {
        if (!account.selecionada) {
            contas.push(account)
            continue
        }
        const settings = (await tolerant(searchAds<CustomerRow>(token, account.contaId, account.loginId, SETTINGS)))?.[0]?.customer
        const tracking = settings?.conversionTrackingSetting
        const owner = tracking?.googleAdsConversionCustomer?.replace("customers/", "") ?? null
        const ownerTracking = owner && owner !== account.contaId ? (await tolerant(searchAds<CustomerRow>(token, owner, account.loginId, SETTINGS)))?.[0]?.customer.conversionTrackingSetting : tracking
        contas.push({ ...account, conversaoContaId: owner, autoTagging: settings?.autoTaggingEnabled ?? false, termosAceitos: ownerTracking?.acceptedCustomerDataTerms ?? false, eclAtivo: ownerTracking?.enhancedConversionsForLeadsEnabled ?? false })
        const rows = owner ? await tolerant(searchAds<ActionRow>(token, owner, account.loginId, ACTIONS)) : null
        for (const { conversionAction: action } of rows ?? []) {
            const key = `${owner}:${action.id}`
            if (actions.has(key)) continue
            actions.set(key, toAction(action, owner!, account.loginId, known.get(key)))
        }
    }
    return { contas, acoes: [...actions.values()].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")) }
}

/** Uma ação pelo ID do Google, na conta dona das conversões da conta escolhida. `acaoId` já vem só com dígitos. */
export async function findAction(token: string, account: IGoogleAccount, acaoId: string, previous: readonly IGoogleAction[]): Promise<IGoogleAction | "ausente" | "incompativel"> {
    const owner = account.conversaoContaId
    const rows = owner ? await tolerant(searchAds<ActionRow>(token, owner, account.loginId, `${ACTION_FIELDS} conversion_action.id = ${acaoId}`)) : null
    const action = rows?.find((row) => String(row.conversionAction.id) === acaoId)?.conversionAction
    if (!owner || !action) return "ausente"
    if (action.status !== "ENABLED" || action.type !== "UPLOAD_CLICKS") return "incompativel"
    return toAction(action, owner, account.loginId, previous.find((item) => item.contaId === owner && item.acaoId === acaoId)?._id)
}

export async function discover(token: string, connection: Pick<IMarketingGoogleConnection, "contas" | "acoes">): Promise<{ contas: IGoogleAccount[]; acoes: IGoogleAction[] }> {
    const contas = await discoverAccounts(token, connection.contas)
    // Uma conta só: não há o que escolher.
    const usable = contas.filter((item) => !item.gerenciadora)
    if (usable.length === 1 && !contas.some((item) => item.selecionada)) usable[0]!.selecionada = true
    return discoverActions(token, contas, connection.acoes)
}
