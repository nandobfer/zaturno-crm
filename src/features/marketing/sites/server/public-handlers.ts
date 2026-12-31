import { ok } from "@/lib/api/responses"
import { MarketingForm, type IMarketingForm } from "@/lib/db/models/MarketingForm"
import { MarketingSubmission, type IMarketingSubmission } from "@/lib/db/models/MarketingSubmission"
import { getRetentionPolicy } from "../../services/policy-service"
import { currentText, isCollectionEnabled, loadMarketingSettings } from "../../services/settings-service"
import { captureSchema, consentProofSchema, diagnosticSchema, serverSubmissionSchema, transferRedeemSchema, transferSchema, webRevokeSchema } from "../schemas"
import { completeSubmission, issueCompletion, receiveSubmission, type ReceiveInput } from "../services/ingestion-service"
import { createTransfer, redeemTransfer, storageDays } from "../services/transfer-service"
import { attributionFromProof, attributionFromServer, isManifestationRevoked, isSharingRevoked, issueConsentProof, manifestationOf, revokeFromSite, serverManifestation } from "../services/web-consent"
import { assertSession, issueSession, markCommunication, neutralReceipt, parsePublicBody, PublicError, publicSiteRoute, receivingForm, reportProblem, submissionConflict } from "./public-http"

/** Configuração lida pelo script; também confirma a instalação. */
export const configRoute = publicSiteRoute({
    canal: "navegador",
    handler: async ({ req, site, caller }) => {
        const companyId = String(site.companyId)
        const { searchParams } = new URL(req.url)
        // Renovar a sessão acompanha um envio: contar como comunicação revelaria o movimento de outra filial.
        if (!searchParams.has("renovacao")) await markCommunication(site)
        const informada = searchParams.get("manifestacao")
        const manifestacao = informada && informada.length <= 64 ? informada : null
        const [forms, coleta, settings, policy, revogada, semCompartilhar] = await Promise.all([
            site.ativo ? (MarketingForm.find({ companyId: site.companyId, siteId: site._id, ativo: true }).lean() as Promise<IMarketingForm[]>) : [],
            isCollectionEnabled(companyId),
            loadMarketingSettings(companyId),
            getRetentionPolicy(),
            manifestacao ? isManifestationRevoked(companyId, manifestacao) : false,
            manifestacao ? isSharingRevoked(companyId, manifestacao) : false,
        ])
        return ok({
            ativo: site.ativo,
            coleta,
            sessao: issueSession(site, caller.tipo === "navegador" ? caller.origem : ""),
            agora: new Date().toISOString(),
            textos: { atribuicao: currentText(settings.textos, "atribuicao")?.versao ?? null, compartilhamento: currentText(settings.textos, "compartilhamento")?.versao ?? null },
            compartilhamento: coleta && settings.finalidades.includes("compartilhamento"),
            // Endereços do mesmo site que podem receber a origem.
            destinos: site.origens.filter((origem) => caller.tipo !== "navegador" || origem !== caller.origem),
            armazenamentoDias: storageDays(policy),
            manifestacaoRevogada: revogada,
            compartilhamentoRevogado: semCompartilhar,
            formularios: forms.map(({ identificador, seletor, confirmacao, confirmacaoValor, mapeamento }) => ({ id: identificador, seletor, confirmacao, confirmacaoValor, mapeamento })),
        })
    },
})

export const diagnosticRoute = publicSiteRoute({
    canal: "navegador",
    handler: async ({ req, site, caller }) => {
        const body = await parsePublicBody(req, diagnosticSchema)
        assertSession(site, caller, body.sessao)
        const form = body.formulario ? ((await MarketingForm.findOne({ companyId: site.companyId, siteId: site._id, identificador: body.formulario }).lean()) as IMarketingForm | null) : null
        await reportProblem(site, body.problemas[0]!, form)
        return neutralReceipt()
    },
})

export const consentRoute = publicSiteRoute({
    canal: "navegador",
    handler: async ({ req, site, caller }) => {
        const body = await parsePublicBody(req, consentProofSchema)
        assertSession(site, caller, body.sessao)
        return ok(await issueConsentProof(site, body, caller.tipo === "navegador" ? caller.origem : ""))
    },
})

/** Leva a origem a outro endereço autorizado do site. A resposta não diz se havia algo a levar. */
export const transferRoute = publicSiteRoute({
    canal: "navegador",
    handler: async ({ req, site, caller }) => {
        const body = await parsePublicBody(req, transferSchema)
        assertSession(site, caller, body.sessao)
        if (!site.origens.includes(body.destino) || (caller.tipo === "navegador" && body.destino === caller.origem)) throw new PublicError(422, "Destino não autorizado neste site", "TRANSFER_DESTINATION", "configuracao")
        await createTransfer(site, body)
        return neutralReceipt()
    },
})

export const transferRedeemRoute = publicSiteRoute({
    canal: "navegador",
    handler: async ({ req, site, caller }) => {
        const body = await parsePublicBody(req, transferRedeemSchema)
        assertSession(site, caller, body.sessao)
        return ok(caller.tipo === "navegador" ? await redeemTransfer(site, body, caller.origem) : { origem: null, encerrada: true })
    },
})

/** Funciona com o site pausado e com o Marketing desligado. */
export const revokeRoute = publicSiteRoute({
    canal: "ambos",
    handler: async ({ req, site, caller }) => {
        const body = await parsePublicBody(req, webRevokeSchema)
        if (body.submissaoId) {
            if (caller.tipo !== "servidor") throw new PublicError(401, "Revogar pelo envio exige a credencial privada", "INVALID_CREDENTIAL", "credencial")
            const submission = (await MarketingSubmission.findOne({ companyId: site.companyId, siteId: site._id, identificador: body.submissaoId }).select("atribuicao.manifestacaoId").lean()) as Pick<IMarketingSubmission, "atribuicao"> | null
            await revokeFromSite(site, submission?.atribuicao.manifestacaoId ?? serverManifestation(site.publicId, body.submissaoId))
            return neutralReceipt()
        }
        const manifestacaoId = manifestationOf(site, body.comprovante ?? "")
        if (!manifestacaoId) throw new PublicError(422, "Comprovante inválido", "INVALID_PROOF", "validacao")
        await revokeFromSite(site, manifestacaoId)
        return neutralReceipt()
    },
})

async function receive(input: ReceiveInput): Promise<Response> {
    if ((await receiveSubmission(input)) === "conflito") throw submissionConflict()
    return neutralReceipt()
}

export const captureRoute = publicSiteRoute({
    canal: "navegador",
    captura: true,
    handler: async ({ req, site, params, caller }) => {
        const body = await parsePublicBody(req, captureSchema)
        assertSession(site, caller, body.sessao)
        const form = await receivingForm(site, params.formId)
        // Formulário confirmado pelo servidor do site não aceita a confirmação do navegador.
        if (form.confirmacao === "api") throw new PublicError(409, "Este formulário recebe só pela API do servidor", "FORM_SERVER_ONLY", "configuracao")
        const atribuicao = body.atribuicao ? attributionFromProof(site, body.atribuicao, new Date()) : null
        const { submissaoId, campos, complemento } = body
        if (!campos) {
            if (!(await completeSubmission({ site, form, submissaoId, complemento: complemento ?? "", atribuicao }))) throw new PublicError(422, "Recibo inválido ou vencido", "INVALID_COMPLETION", "validacao")
            return neutralReceipt()
        }
        await receive({ site, form, canal: "navegador", submissaoId, campos, atribuicao })
        return ok({ recebido: true, complemento: issueCompletion({ site, form, submissaoId }) }, { status: 202 })
    },
})

export const submissionRoute = publicSiteRoute({
    canal: "servidor",
    handler: async ({ req, site, params }) => {
        const body = await parsePublicBody(req, serverSubmissionSchema)
        const form = await receivingForm(site, params.formId)
        const now = new Date()
        const atribuicao = body.atribuicao ? attributionFromProof(site, body.atribuicao, now) : await attributionFromServer(site, body, now)
        return receive({ site, form, canal: "api", submissaoId: body.submissaoId, campos: body.campos, atribuicao, now })
    },
})
