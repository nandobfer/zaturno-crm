import { PIXEL_STANDARD_EVENTS } from "../../conversions/destinations/meta-web/constants"
import type { PixelTarget } from "../../conversions/destinations/meta-web/pixel-target"
import type { MarketingFormDto, MarketingSiteDto, MarketingSitesDto, WhatsAppButtonDto } from "../types"

/** Trechos copiáveis da instalação (ZC-94). Nenhum leva a credencial privada. */
export interface SnippetContext {
    site: Pick<MarketingSiteDto, "publicId">
    form: Pick<MarketingFormDto, "identificador" | "confirmacaoValor"> | null
    /** Botão de WhatsApp do exemplo (ZC-97). */
    botao?: Pick<WhatsAppButtonDto, "identificador" | "numero"> | null
    empresa: string
    instalacao: MarketingSitesDto["instalacao"]
    textos: MarketingSitesDto["textos"]
}

const formOf = ({ form }: SnippetContext) => form?.identificador ?? "contato"

export const scriptSnippet = ({ site, empresa, instalacao }: SnippetContext) => `<script async src="${instalacao.scriptUrl}" data-empresa="${empresa}" data-site="${site.publicId}"></script>`

/** O GTM remove atributos `data-*` de tags script no HTML personalizado: a tag é criada por código. */
export const gtmSnippet = ({ site, empresa, instalacao }: SnippetContext) => `<script>
  (function () {
    var s = document.createElement("script");
    s.async = true;
    s.src = "${instalacao.scriptUrl}";
    s.setAttribute("data-empresa", "${empresa}");
    s.setAttribute("data-site", "${site.publicId}");
    document.head.appendChild(s);
  })();
</script>`

export const consentSnippet = ({ textos }: SnippetContext) => `<script>
  window.zaturnoMarketing = window.zaturnoMarketing || [];
  // Chame quando o visitante responder ao aviso de cookies e a cada página, com a escolha guardada.
  zaturnoMarketing.push(["consentimento", {
    atribuicao: true,
    compartilhamento: false,
    textos: { atribuicao: ${textos.atribuicao ?? 1} },
    referencia: "id-do-registro-no-seu-aviso"
  }]);
  // Redirecionamento por código a outro endereço do mesmo site:
  // location.href = zaturnoMarketing.transferir("https://contato.empresa.com.br/");
  // Quando o visitante retirar a autorização:
  // zaturnoMarketing.push(["revogar"]);
</script>`

export const confirmSnippet = (context: SnippetContext) => `window.zaturnoMarketing = window.zaturnoMarketing || [];
// No evento submit, guarde o identificador desta tentativa:
var envio = zaturnoMarketing.envio ? zaturnoMarketing.envio("${formOf(context)}") : null;
// Depois que o site aceitar esta tentativa:
zaturnoMarketing.push(["confirmar", "${formOf(context)}", { submissaoId: envio }]);`

export const dataLayerSnippet = (context: SnippetContext) => `window.dataLayer = window.dataLayer || [];
// No evento submit, guarde o identificador desta tentativa:
var envio = window.zaturnoMarketing && zaturnoMarketing.envio ? zaturnoMarketing.envio("${formOf(context)}") : null;
// Depois que o site aceitar esta tentativa:
dataLayer.push({ event: "${context.form?.confirmacaoValor || "formulario_enviado"}", zaturno: { submissaoId: envio } });`

/** Mesmo Pixel, evento e identificador nos dois lados, para a Meta reconhecer um evento só (ZC-99). */
export const pixelSnippet = (context: SnippetContext, { pixelId, evento }: PixelTarget) => `// No evento submit, guarde o identificador e declare o Pixel e o evento que vão medir o envio:
var envio = window.zaturnoMarketing && zaturnoMarketing.envio ? zaturnoMarketing.envio("${formOf(context)}", { pixel: { id: "${pixelId}", evento: "${evento}" } }) : null;
// Depois que o site aceitar esta tentativa, no lugar do evento que o Pixel já envia.
// O CRM confere a autorização na hora. Retirada ou sem resposta, medicao é nulo e o Pixel não dispara:
if (envio && zaturnoMarketing.pixelLiberado) zaturnoMarketing.pixelLiberado(envio, function (medicao) {
  if (medicao && window.fbq) fbq("${PIXEL_STANDARD_EVENTS.includes(evento) ? "trackSingle" : "trackSingleCustom"}", medicao.id, medicao.evento, {}, { eventID: envio });
});`

export const hiddenFieldsSnippet = (context: SnippetContext) => `<form data-zaturno-form="${formOf(context)}">
  <!-- seus campos -->
  <input type="hidden" name="zaturno_submissao">
  <input type="hidden" name="zaturno_atribuicao">
</form>`

const buttonOf = ({ botao }: SnippetContext) => ({ id: botao?.identificador ?? "orcamento", url: `https://wa.me/${botao?.numero?.telefone ?? "5511999999999"}` })

export const whatsappSnippet = (context: SnippetContext) => `<a href="${buttonOf(context).url}" data-zaturno-whatsapp="${buttonOf(context).id}">
  Falar no WhatsApp
</a>`

export const whatsappUrlSnippet = (context: SnippetContext) => `var endereco = "${buttonOf(context).url}";
if (window.zaturnoMarketing && zaturnoMarketing.whatsapp) endereco = zaturnoMarketing.whatsapp("${buttonOf(context).id}", endereco);
window.open(endereco, "_blank");`

export const apiSnippet = (context: SnippetContext) => `curl -X POST "${context.instalacao.apiUrl}/${context.site.publicId}/formularios/${formOf(context)}/submissoes" \\
  -H "Authorization: Bearer $ZATURNO_CREDENCIAL" \\
  -H "Content-Type: application/json" \\
  -d '{
    "submissaoId": "valor-do-campo-zaturno_submissao",
    "campos": { "nome": "Maria Souza", "celular": "(45) 99988-7766" },
    "atribuicao": "valor-do-campo-zaturno_atribuicao"
  }'`
