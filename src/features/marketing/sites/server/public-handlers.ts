import { ok } from "@/lib/api/responses"
import { MarketingForm, type IMarketingForm } from "@/lib/db/models/MarketingForm"
import { MarketingSubmission, type IMarketingSubmission } from "@/lib/db/models/MarketingSubmission"
import { getRetentionPolicy } from "../../services/policy-service"
import { currentText, isCollectionEnabled, loadMarketingSettings } from "../../services/settings-service"
import { BROWSER_STORAGE_DAYS } from "../constants"
import { captureSchema, consentProofSchema, diagnosticSchema, serverSubmissionSchema, webRevokeSchema } from "../schemas"
import { receiveSubmission, type ReceiveInput } from "../services/ingestion-service"
import { attributionFromProof, attributionFromServer, isManifestationRevoked, issueConsentProof, manifestationOf, revokeFromSite, serverManifestation } from "../services/web-consent"
import { assertSession, issueSession, markCommunication, neutralReceipt, parsePublicBody, PublicError, publicSiteRoute, receivingForm, reportProblem, submissionConflict } from "./public-http"

/** Configuração lida pelo script; também confirma a instalação. */
export const configRoute = publicSiteRoute({
    canal: "navegador",
    handler: async ({ req, site, caller }) => {
        const companyId = String(site.companyId)
        await markCommunication(site)
        const manifestacao = new URL(req.url).searchParams.get("manifestacao")
        const [forms, coleta, settings, policy, revogada] = await Promise.all([
            site.ativo ? (MarketingForm.find({ companyId: site.companyId, siteId: site._id, ativo: true }).lean() as Promise<IMarketingForm[]>) : [],
            isCollectionEnabled(companyId),
            loadMarketingSettings(companyId),
            getRetentionPolicy(),
            manifestacao && manifestacao.length <= 64 ? isManifestationRevoked(companyId, manifestacao) : false,
        ])
        return ok({
            ativo: site.ativo,
            coleta,
            sessao: issueSession(site, caller.tipo === "navegador" ? caller.origem : ""),
            agora: new Date().toISOString(),
            textos: { atribuicao: currentText(settings.textos, "atribuicao")?.versao ?? null, compartilhamento: currentText(settings.textos, "compartilhamento")?.versao ?? null },
            armazenamentoDias: Math.min(BROWSER_STORAGE_DAYS, policy.prazos.retencaoEvidencias, policy.prazos.validadeAutorizacao),
            manifestacaoRevogada: revogada,
            formularios: forms.map(({ identificador, seletor, confirmacao, confirmacaoValor, mapeamento }) => ({ id: identificador, seletor, confirmacao, confirmacaoValor, mapeamento })),
        })
    },
})

export const diagnosticRoute = publicSiteRoute({
    canal: "navegador",
    handler: async ({ req, site, caller }) => {
        const body = await parsePublicBody(req, diagnosticSchema)
        assertSession(site, caller, body.sessao)
        await reportProblem(site, body.problemas[0]!)
        return neutralReceipt()
    },
})

export const consentRoute = publicSiteRoute({
    canal: "navegador",
    handler: async ({ req, site, caller }) => {
        const body = await parsePublicBody(req, consentProofSchema)
        assertSession(site, caller, body.sessao)
        return ok(await issueConsentProof(site, body))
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
        return receive({ site, form, canal: "navegador", submissaoId: body.submissaoId, campos: body.campos, atribuicao })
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
