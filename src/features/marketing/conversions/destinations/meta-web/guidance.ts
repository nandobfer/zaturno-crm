import { IMPEDIMENT_LABELS, type Impediment } from "../../constants"
import { IMPEDIMENT_GUIDANCE } from "../meta-whatsapp/constants"
import type { GuidedImpediment } from "../meta-whatsapp/types"

/** O que fazer em cada impedimento da Meta Ads (ZC-99): a mesma orientação na tela e no Assistente. */
const WEB_GUIDANCE: Partial<Record<Impediment, string>> = {
    vinculo_atencao: "Corrija o vínculo em Configurações › Marketing › Meta Ads.",
    canal_nao_informado: "Informe por qual canal o cliente fechou este resultado.",
    canal_de_mensagem: "Resultado de WhatsApp sai pela Meta Ads — WhatsApp.",
    destino_ambiguo: "Mais de um vínculo receberia este resultado. Deixe o evento ligado em só um deles.",
    envio_nao_identificado: "O formulário deste resultado não foi encontrado. Ele não pode ser enviado.",
    sinais_da_visita_ausentes: "Atualize o código do site para informar o navegador do visitante. Vale para os próximos envios.",
    pagina_ausente: "Confira se a página do formulário está nos endereços do site. Vale para os próximos envios.",
    sinais_insuficientes: "Peça e-mail ou telefone no formulário, ou complete o contato.",
    formulario_ja_registrado: "O envio do formulário já representa este lead. Nada a fazer.",
    pixel_divergente: "Use no vínculo o mesmo conjunto de dados do Pixel do site.",
    pixel_sem_chave: "Passe ao Pixel o identificador do envio, como no código de exemplo. Vale para os próximos envios.",
    pixel_evento_divergente: "Copie de novo o código do Pixel em Sites e formulários › Instalar. Vale para os próximos envios.",
    fora_da_transmissao: "Só saem resultados posteriores à última ativação, dos sites e eventos do vínculo. Este não é mais enviado.",
    pixel_janela_vencida: "Passaram 48 horas e a Meta contaria o resultado duas vezes. Ele não é mais enviado.",
}

export const webGuided = (codes: readonly Impediment[]): GuidedImpediment[] => codes.map((codigo) => ({ codigo, texto: IMPEDIMENT_LABELS[codigo], orientacao: WEB_GUIDANCE[codigo] ?? IMPEDIMENT_GUIDANCE[codigo] ?? null }))
