import type { MarketingFormDto, MarketingSiteDto, MarketingSitesDto } from "../types"

/** Trechos copiáveis da instalação (ZC-94). Nenhum leva a credencial privada. */
export interface SnippetContext {
    site: Pick<MarketingSiteDto, "publicId">
    form: Pick<MarketingFormDto, "identificador" | "confirmacaoValor"> | null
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
  // Quando o visitante retirar a autorização:
  // zaturnoMarketing.push(["revogar"]);
</script>`

export const confirmSnippet = (context: SnippetContext) => `// Depois que o site aceitar o formulário:
window.zaturnoMarketing = window.zaturnoMarketing || [];
zaturnoMarketing.push(["confirmar", "${formOf(context)}"]);`

export const dataLayerSnippet = ({ form }: SnippetContext) => `// Depois que o site aceitar o formulário:
window.dataLayer = window.dataLayer || [];
dataLayer.push({ event: "${form?.confirmacaoValor || "formulario_enviado"}" });`

export const hiddenFieldsSnippet = (context: SnippetContext) => `<form data-zaturno-form="${formOf(context)}">
  <!-- seus campos -->
  <input type="hidden" name="zaturno_submissao">
  <input type="hidden" name="zaturno_atribuicao">
</form>`

export const apiSnippet = (context: SnippetContext) => `curl -X POST "${context.instalacao.apiUrl}/${context.site.publicId}/formularios/${formOf(context)}/submissoes" \\
  -H "Authorization: Bearer $ZATURNO_CREDENCIAL" \\
  -H "Content-Type: application/json" \\
  -d '{
    "submissaoId": "valor-do-campo-zaturno_submissao",
    "campos": { "nome": "Maria Souza", "celular": "(45) 99988-7766" },
    "atribuicao": "valor-do-campo-zaturno_atribuicao"
  }'`
