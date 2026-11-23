import type { ScreenTab } from "@/features/layout/tabs/screen-tabs"
import type { IconName } from "@/components/zaturno/icons/registry"

/** Limites e textos do Aprender (painel de cursos). Módulo PURO: vale no servidor e no navegador. */

export const COURSE_TITLE_MAX = 80
export const COURSE_DESCRIPTION_MAX = 200
export const LESSON_TITLE_MAX = 80
export const LESSON_DESCRIPTION_MAX = 240
export const LEARNED_TITLE_MAX = 60
export const LEARNED_DETAIL_MAX = 160
export const LEARNED_ITEMS = 3
export const CHAPTER_TITLE_MAX = 80
export const CATEGORY_NAME_MAX = 40

export const MAX_VIDEO_BYTES = 500 * 1024 * 1024
export const MAX_COVER_BYTES = 5 * 1024 * 1024
export const VIDEO_MIME = "video/mp4"
export const COVER_MIMES = ["image/jpeg", "image/png"] as const
/** Tamanho de cada parte do envio (o S3 exige no mínimo 5 MB, exceto na última). */
export const VIDEO_PART_BYTES = 16 * 1024 * 1024
export const MAX_VIDEO_PARTS = 10_000

/** Slugs que o painel usa como rota própria. */
/** Endereços de curso reservados: a lista e as abas da tela ocupam esses segmentos no caminho (ZC-27). */
export const RESERVED_COURSE_SLUGS = ["novo", "cursos", "categorias"] as const

export const LEARNING_UPDATED_EVENT = "learning-updated"
/** Aviso dos alunos (canal `private-learning-catalog`): o catálogo mudou; o cliente refaz as consultas. */
export const LEARNING_CATALOG_UPDATED_EVENT = "learning-catalog-updated"

/** Regras do player e do progresso da área dos alunos. */
export const RESUME_MIN_SECONDS = 5
export const RESUME_TAIL_SECONDS = 10
export const AUTO_COMPLETE_RATIO = 0.9
export const POSITION_SAVE_INTERVAL_MS = 10_000
/** Validade da URL assinada do vídeo (cerca de 6 horas). */
export const STUDENT_VIDEO_URL_TTL_SECONDS = 6 * 60 * 60

export const CATEGORY_SEED = ["Visão geral", "Vendas", "Marketing", "Gestão", "Cadastros"] as const

export const COURSE_STATUS_VALUES = ["rascunho", "publicado", "arquivado"] as const
export const LESSON_STATUS_VALUES = ["rascunho", "publicada", "arquivada"] as const
export type CourseStatusValue = (typeof COURSE_STATUS_VALUES)[number]
export type LessonStatusValue = (typeof LESSON_STATUS_VALUES)[number]

export const COURSE_STATUS_LABELS = { rascunho: "Rascunho", publicado: "Publicado", arquivado: "Arquivado" } as const
export const LESSON_STATUS_LABELS = { rascunho: "Rascunho", publicada: "Publicada", arquivada: "Arquivada" } as const

export const MSG = {
    categoryExists: "Já existe uma categoria com esse nome.",
    slugExists: "Já existe um curso com esse endereço.",
    videoInvalid: "Envie um vídeo MP4 de até 500 MB.",
    videoUnreadable: "Não foi possível ler este vídeo. Envie outro MP4.",
    coverInvalid: "Envie uma imagem JPG ou PNG de até 5 MB.",
    listChanged: "A lista mudou. Recarregue.",
    publishNoLesson: "Publique ao menos uma aula antes de publicar o curso.",
} as const

/** Ícones do registro aprovado do Design System que o curso pode usar, com o nome em português. */
export const LEARNING_ICONS: ReadonlyArray<{ name: IconName; label: string }> = [
    { name: "house", label: "Início" },
    { name: "layout-dashboard", label: "Painel" },
    { name: "square-kanban", label: "Funil" },
    { name: "message-square", label: "Mensagens" },
    { name: "megaphone", label: "Campanhas" },
    { name: "send", label: "Envios" },
    { name: "headset", label: "Atendimento" },
    { name: "users", label: "Equipe" },
    { name: "user", label: "Pessoa" },
    { name: "contact", label: "Contatos" },
    { name: "handshake", label: "Negociação" },
    { name: "building-2", label: "Empresa" },
    { name: "store", label: "Loja" },
    { name: "shopping-cart", label: "Pedidos" },
    { name: "package", label: "Produtos" },
    { name: "warehouse", label: "Estoque" },
    { name: "truck", label: "Entregas" },
    { name: "receipt", label: "Propostas" },
    { name: "file-text", label: "Documentos" },
    { name: "file-pen-line", label: "Contratos" },
    { name: "clipboard-list", label: "Tarefas" },
    { name: "list-checks", label: "Etapas" },
    { name: "calendar-days", label: "Agenda" },
    { name: "map-pin", label: "Visitas" },
    { name: "chart-column", label: "Relatórios" },
    { name: "chart-line", label: "Tendências" },
    { name: "chart-pie", label: "Participação" },
    { name: "trending-up", label: "Crescimento" },
    { name: "banknote", label: "Valores" },
    { name: "wallet", label: "Carteira" },
    { name: "tag", label: "Ofertas" },
    { name: "database", label: "Cadastros" },
    { name: "settings", label: "Configurações" },
    { name: "shield-check", label: "Segurança" },
    { name: "sparkles", label: "Inteligência artificial" },
    { name: "star", label: "Destaque" },
    { name: "bell", label: "Avisos" },
    { name: "globe", label: "Web" },
    { name: "sprout", label: "Agro" },
    { name: "tractor", label: "Máquinas" },
]

export const DEFAULT_LEARNING_ICON: IconName = LEARNING_ICONS[0]!.name

/** Abas da tela do curso, cada uma no caminho (`/administracao/cursos/{endereco}/aulas`, ZC-27). */
export const COURSE_SCREEN_TABS = [
    { id: "dados", label: "Dados" },
    { id: "aulas", label: "Aulas" },
    { id: "acesso", label: "Acesso" },
] as const satisfies readonly ScreenTab[]
export type CourseTabName = (typeof COURSE_SCREEN_TABS)[number]["id"]
