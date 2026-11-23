# Aprender — painel de cursos (Administração › Cursos)

Painel da **Administração** (`/administracao/cursos`) onde o administrador cadastra os cursos e as aulas
do **Aprender**: envia os vídeos, organiza a ordem, publica, arquiva e escolhe **quais empresas e quais
perfis** veem cada curso. É a origem dos cursos que a área dos alunos mostra (seção **"Aprender — área dos
alunos"**, mais abaixo).

> Tudo aqui é **GLOBAL** (sem `companyId`): cursos, aulas, categorias e progresso valem para o grupo todo;
> quem vê o quê é decidido pelo acesso do curso (empresas **E** perfis).

## Permissão e menu

- Folha `learning.manage` ("Gerenciar cursos", `sensitive`) no grupo **Cursos do Aprender** da Administração
  (`src/lib/permissions/catalog.ts`). No lançamento só o Administrador a tem (coringa `*`); nenhum cargo
  salvo foi reescrito.
- Item **Cursos** no menu da Administração, logo depois de **Perfis** (`navigation.ts`, `requires:
  ["learning.manage"]`). Sem a permissão, o item não aparece e a URL direta mostra a tela de acesso negado
  (`RouteGuard`); as APIs respondem 403.
- O grupo **Aprender** da tela Perfis usa `roles.view` (ver) e `roles.edit` + hierarquia (gravar), não
  `learning.manage`.

## Dados (coleções globais)

| Coleção | Conteúdo |
|---|---|
| `learning_categories` | `nome`, `nomeNormalizado` (único, sem acento e sem diferenciar maiúsculas), `ativa`. Nunca é excluída |
| `learning_courses` | `slug` (único), `titulo`, `descricao`, `categoriaId`, `icone`, `capa` (`null` = a da primeira aula publicada), `boasVindas` (índice parcial único), `status` (`rascunho`/`publicado`/`arquivado`), `ordem`, `empresas {todas, ids}`, `perfis[]`, `excecoes[{empresaId, perfilId}]` (perfil bloqueado numa empresa; começa vazia) |
| `learning_lessons` | `cursoId`, `ordem`, `titulo`, `descricao`, `aprendizados` (3), `telas`, `video`, `quadroKey`, `capa {key, origem}`, `capitulos`, `status` (`rascunho`/`publicada`/`arquivada`) |
| `learning_progress` | `userId`, `cursoId`, `aulaId`, `posicaoSegundos`, `maisAdianteSegundos`, `concluida`, `concluidaEm`, `updatedAt` (índice único `{userId, aulaId}`). O painel só **lê e ajusta**; quem grava é a área dos alunos |

- Migração `learning-categories-seed` (idempotente): Visão geral, Vendas, Marketing, Gestão e Cadastros.
  Rodar de novo não duplica nem desfaz renomeações/desativações. Não há cursos de semente.
- **Endereço (slug)**: formato das empresas (3 a 40 letras minúsculas, números e hífen), único, `novo` e
  reservado. É **editável**: na janela "Novo curso" vem preenchido a partir do título e acompanha o título
  até a pessoa editá-lo (sugestão com `-2`, `-3`… se já existir); na aba Dados mudar o título **não** muda o
  endereço. Trocar o endereço **não redireciona**: o antigo passa a dar "Curso não encontrado" e a tela vai
  para o novo. Repetido → 409 no campo (`Já existe um curso com esse endereço.`), sem sufixo automático.
- **Perfis com acesso** ficam no curso (`perfis`); a tela Perfis lê e grava a mesma lista. O Administrador
  nunca entra na lista (vê todos).
- **Exceções** (`excecoes`): pares (empresa, perfil) **bloqueados**, para liberar o curso a uma empresa e a um perfil
  mas não à combinação dos dois (ex.: empresas A, B e C e perfis 1 a 4, menos o perfil 4 na empresa B). Cursos
  existentes não têm exceções e seguem iguais (sem migração).

## Regras de negócio

- **Quem vê o curso** — `canSeeCourse` (`utils/can-see-course.ts`, usada também pela área dos alunos): Administrador vê
  todos; os demais precisam de pelo menos uma empresa marcada **E** pelo menos um perfil **ativo** marcado, **num
  par que não esteja nas exceções**: basta UM par (empresa da pessoa × perfil da pessoa) liberado e fora das
  exceções (quem é de A e de B com o perfil 4 e exceção (B, 4) ainda vê pela A). O catálogo, a abertura do curso e a
  aula dos alunos usam a mesma regra (404 igual ao de curso inexistente). "Todas as empresas" libera também as
  cadastradas depois; as exceções continuam valendo e uma empresa nova começa sem exceção. Quem tem `companyAccess = "all"` conta como
  vinculado a todas as empresas ativas. Curso publicado sem aula publicada não aparece no Aprender.
- **Novo curso**: nasce em Rascunho, para todas as empresas e nenhum perfil, no fim da ordem; só categorias
  ativas. Categoria desativada continua nos cursos que já a usam ("<nome> (desativada)") e não pode ser
  escolhida em outro curso (422).
- **Boas-vindas**: só um curso. Salvar com a marca tira do anterior (antes de marcar o novo) e a auditoria
  registra os dois.
- **Status do curso**: Publicar exige ao menos uma aula publicada (422); sem empresas ou sem perfis a tela
  confirma antes. Arquivar mantém o progresso; Restaurar volta para Rascunho. **Excluir** só em Rascunho ou
  sem ninguém com progresso (409 `COURSE_HAS_PROGRESS`); apaga aulas, progresso e arquivos do storage.
  Em rascunho com progresso (arquivado e restaurado), o progresso é apagado junto.
- **Acesso**: cada marcação grava na hora (otimista, com reversão e toast), de forma atômica (`$addToSet`/`$pull` só no item tocado): marcações em paralelo e a edição concorrente pela tela Perfis não se sobrescrevem. Desmarcar "Todas as empresas"
  marca uma a uma as empresas atuais. **"Todos os perfis"** (`PATCH .../access` com `{ tipo: "perfis", marcado }`) marca
  de uma vez, e de forma atômica (`$addToSet` com `$each`), os perfis **ativos** (fora o Administrador) ou, ao desmarcar,
  tira todos (`$pull` com `$in`); o que outra pessoa marcou no meio tempo fica. Um único registro de auditoria do curso
  (`antes`/`depois` com empresas, perfis e **exceções**; as exceções que sumiram por uma mudança aparecem em `excecoesRemovidas`).
- **Exceção por empresa** (`PATCH .../access` com `{ tipo: "combinacao", empresaId, perfilId, marcado }`): `marcado:
  false` bloqueia o perfil só naquela empresa (`$addToSet` em `excecoes`); `true` devolve o acesso (`$pull`). Só vale
  com a empresa (ou "Todas") **e** o perfil liberados: um único `updateOne` com esse filtro, senão 409
  `PAIR_NOT_RELEASED`; Administrador → 422 `ADMIN_ALWAYS`; empresa ou perfil inexistente → 404. As exceções
  **acompanham** as listas: tirar um perfil, uma empresa ou "Desmarcar todos os perfis" apaga as exceções
  deles (mesma gravação atômica); "Marcar todos os perfis" e ligar/desligar "Todas as empresas" não mexem nelas. Tirar o
  curso do perfil na tela Perfis (`setRoleCourses`) e excluir o perfil (`removeRoleFromCourses`) também as apagam, e a
  auditoria do curso registra as empresas em que o perfil estava bloqueado (`excecoes` no antes, `excecoesRemovidas` no depois).
- **Ordem** de cursos e de aulas: lista completa de ids; lista diferente da atual → 409 "A lista mudou.
  Recarregue.". Com busca ou filtro ativos a alça fica desligada.
- **Aula**: nasce só quando o vídeo é enviado ou no primeiro Salvar. Publicar salva e publica; faltando algo,
  422 `LESSON_INCOMPLETE` com a lista (a tela mostra "Para publicar, falta:" e destaca os campos). Capítulos:
  `mm:ss`, título obrigatório, não depois do fim do vídeo, sem dois no mesmo momento; gravados em ordem de
  tempo; capítulo depois do fim (vídeo trocado por um mais curto) bloqueia Salvar e Publicar.
- **Vídeo**: MP4 até 500 MB, **multipart** direto do navegador ao S3 (`video/start` → `video/parts` →
  `video/complete`, `abort` ao cancelar/fechar). Duração e quadro (JPEG) saem do vídeo no navegador; o
  servidor confere tipo e tamanho (HEAD) e apaga o que não servir. Trocar o vídeo de aula já assistida exige
  confirmação (o servidor repete: 409 `VIDEO_REPLACE_NEEDS_CONFIRM`); ao concluir, quem estava no meio volta
  ao início, quem concluiu continua concluído e o arquivo antigo é apagado.
- **Capas** (JPG/PNG até 5 MB): PUT assinado + confirmação; gravam na hora. O curso volta à capa automática
  ("Usar a da primeira aula") e a aula ao quadro do vídeo ("Usar o quadro do vídeo").
- **Excluir perfil** tira o perfil de `perfis` de todos os cursos (`removeRoleFromCourses`).

## API (todas globais, sessão, Zod, `ApiResponse`; `learning.manage` → 403)

`/api/learning/`: `categories` (GET/POST), `categories/{id}` (PATCH), `access-options` (GET),
`courses` (GET/POST), `course-order` (PATCH), `courses/{slug}` (GET/PATCH/DELETE),
`courses/{slug}/{publish|archive|restore}` (POST), `courses/{slug}/access` (PATCH: `todas`, `empresa`, `perfil`, `perfis` ou `combinacao`),
`courses/{slug}/cover` (POST presign/confirm, DELETE), `courses/{slug}/lessons` (GET/POST),
`courses/{slug}/lessons/order` (PATCH), `lessons/{id}` (GET/PATCH/DELETE),
`lessons/{id}/{publish|unpublish|archive|restore}` (POST), `lessons/{id}/viewers` (GET),
`lessons/{id}/cover` (POST/DELETE), `video/{start|parts|complete|abort}` (POST; o `abort` apaga também o quadro já enviado, só se estiver na mesma aula do vídeo, for `quadro-*.jpg` e nenhuma aula o referenciar; senão 400).
Perfis: `GET/PUT /api/roles/{id}/learning-courses` (`roles.view` / `roles.edit` + hierarquia; o `GET` traz, por curso, `excecoes`: os nomes das empresas em que o perfil está bloqueado). O `PUT` recebe só o que o formulário mudou (`{ adicionar, remover }`, aplicado com `$addToSet`/`$pull`), para não desfazer o que outra pessoa mudou no curso enquanto o formulário estava aberto.

## Telas do painel (interface)

- **Abas** (`/administracao/cursos` e `/administracao/cursos/{slug}`): cada aba tem ícone à esquerda do rótulo
  (Cursos, Categorias, Dados, Aulas, Acesso) e o contador (ex.: `Aulas 5`) fica centralizado na vertical com o rótulo
  e o ícone (já vem do `Tabs` compartilhado: medido no Chrome, o centro do contador, do ícone e da aba coincidem; nada a
  ajustar). **Cursos** e **Aulas** usam
  `GraduationCap` e `CirclePlay` do lucide direto (o registro de ícones do DS ainda não tem ícone de curso ou de
  aula; trocar quando o registro tiver).
- **Aba Cursos**: o aviso "Arraste pela alça para mudar a ordem. É a mesma ordem do menu e do início do Aprender."
  fica **antes do primeiro card** (com busca ou filtro ativos vira "Para mudar a ordem, limpe a busca e o filtro.");
  a mesma frase é a **dica da alça** de arrastar (`SortableList` ganhou a prop opcional `handleTooltip`; alça
  desligada não tem dica). No card, a linha de acesso (empresas e perfis, cada uma com ícone) fica **abaixo** da linha
  categoria · aulas · tempo, na mesma coluna; com exceções acrescenta "N exceções" (ícone de bloqueio).
- **Aba Categorias**: campo "Nome da nova categoria:"; bloco "Regras das categorias" antes da primeira categoria
  (categoria desativada some do filtro do Aprender e não pode ser escolhida em novos cursos; os cursos que já têm a
  categoria continuam com ela; não há exclusão); botão **Renomear** com ícone de lápis.
- **Aba Dados**: Título, Endereço (slug) e Categoria na mesma linha (`xl`: três colunas, o endereço com mínimo de
  14rem por causa do prefixo fixo e da dica, e a categoria à direita; abaixo de `xl`, duas colunas e a categoria ocupa a
  linha inteira; medido: com janela de 1280 px o endereço fica com ~309 px); descrição mais perto da dica do endereço;
  Ícone e Capa lado a lado (`md`); o interruptor "Curso de boas-vindas" fica à esquerda, centralizado na vertical
  com o título e a descrição.
- **Aba Acesso**: **grade empresa × perfil** (`CourseAccessTab` → `CourseAccessMatrix`, `AccessRoleHeader`,
  `AccessCompanyRow`, `AccessLegend`; regras puras em `utils/access-matrix.ts`). Título "Quem pode ver este curso",
  explicação e, à direita, o resumo "**N** de M combinações" (N animado): N = quadrados preenchidos, M = empresas ×
  perfis da grade; abaixo, "N exceções" quando há quadrados bloqueados.
  - **Colunas = perfis** (o Administrador não é coluna: sempre vê, fica só na legenda). O nome é um botão
    `aria-pressed` com um ponto na cor do perfil; clicar libera ou tira o perfil (`tipo: "perfil"`). Perfil inativo
    aparece com "inativo" e nunca preenche quadrados (não dá acesso, igual a `canSeeCourse`).
  - **Linhas = empresas**: caixa com o nome (`tipo: "empresa"`); a linha "Todas as empresas" (`tipo: "todas"`)
    explica o estado ("Desmarcado: só as empresas marcadas abaixo." / "Marcado: todas as empresas, inclusive as
    cadastradas depois."); com ela ligada as empresas ficam marcadas e bloqueadas.
  - **Quadrados = o perfil naquela empresa** (botão de alternância `aria-pressed`, nome "Empresa · Perfil"), com três
    estados (`cellState`): **vê** (preenchido na cor do perfil; clicar bloqueia só nesta empresa), **bloqueado nesta
    empresa** (borda tracejada na cor do perfil com o ícone de bloqueio; clicar devolve o acesso) e **não vê** (empresa
    ou perfil não liberado, ou perfil ou empresa **inativos**, que nunca dão acesso: tracejado neutro, sem clique, dica
    "Libere a empresa e o perfil para escolher" ou "Empresa inativa: ninguém vê o curso por ela"). A troca é otimista (reversão e toast de erro) e anima em Framer Motion. Toasts: "<perfil> deixa/passa a
    ver o curso em <empresa>." A linha traz um texto só para leitor de tela com os perfis que veem e os bloqueados.
  - **Avisos**: "Nenhuma combinação liberada. Só administradores vão ver este curso." (empresas e perfis marcados, mas todo
    par bloqueado ou só perfis inativos); o Publicar também pergunta ("Publicar sem nenhuma combinação liberada?"),
    depois das perguntas de empresas e de perfis.
  - **"Marcar todos os perfis" / "Desmarcar todos os perfis"** fica no canto da grade (`tipo: "perfis"`; vale para os
    perfis ativos, fora o Administrador). Também é otimista: a grade usa os perfis ativos do cache de empresas e
    perfis e volta se o servidor recusar.
  - Legenda "vê o curso" / "bloqueado nesta empresa" / "não vê" e a nota "O Administrador sempre vê tudo · Mesma escolha em Perfis, grupo Aprender".
    Sem empresa ou sem perfil (além do Administrador) a aba mostra um estado vazio dizendo o que cadastrar.

## Código

`src/features/learning/` — `schemas/` (Zod compartilhado API/formulários), `services/` (categorias, cursos,
acesso, aulas, mídia; `shared.ts` com auditoria e aviso em tempo real), `utils/` (regras puras),
`hooks/` (TanStack Query, mutações otimistas, `useMultipartVideoUpload`, `useLearningRealtime`),
`components/`. Genéricos reaproveitáveis em `src/components/crm/`: `sortable-list.tsx` (dnd-kit) e
`icon-grid-picker.tsx`. Storage: `src/lib/storage/keys.ts` (`learning/courses/{cursoId}/…`, recurso
"Vídeos e capas do Aprender" no monitor) e as funções multipart/exclusão em `s3.ts`.

## Auditoria e tempo real

- `recordAudit` sem empresa, entidades `CursoAprender`, `AulaAprender` e `CategoriaAprender`; ações
  `CRIAR`, `ATUALIZAR`, `EXCLUIR`, `MOVER`, e as novas `PUBLICAR`, `ARQUIVAR`, `RESTAURAR`. A mudança dos
  perfis com acesso feita pela tela Perfis audita o **Perfil** e cada **curso**.
- Depois de cada mutação o servidor publica `learning-updated` no canal privado global `private-learning`
  (autorizado por `learning.manage`), com payload mínimo `{ tipo, cursoId?, aulaId? }`. O painel invalida o
  cache e refaz as consultas ao reconectar. Os alunos usam outro canal (`private-learning-catalog`, ver abaixo).

## Limitações conhecidas

- Envio abandonado (aba fechada) deixa partes pendentes no S3: configurar regra de ciclo de vida do bucket
  para multipart incompleto. O CORS do bucket precisa liberar `PUT` e expor o cabeçalho `ETag`.
- Não há exclusão de empresa no CRM, então `empresas.ids` não é limpo por esse motivo.
- Acima de 50 itens, a lista de cursos (e de aulas) vira uma área rolável virtualizada (TanStack Virtual): só as linhas visíveis ficam no DOM, e arrastar vale entre as linhas desenhadas.
- Dois administradores editando ao mesmo tempo: vale a última gravação; o tempo real atualiza a tela.

---

# Aprender — área dos alunos (`/aprender`)

Área da **plataforma** (fora de qualquer CRM de empresa, como a Administração): os mesmos cursos e o mesmo
progresso em qualquer CRM. Abre para **todo usuário logado**, sem folha de permissão; o que muda de uma pessoa para
outra são os cursos que ela vê. `aprender` é **slug reservado** (`reserved-slugs.ts`):
conferir se já existe empresa com esse slug antes do deploy.

## Telas e rotas (`src/app/(learning)/aprender/`)

| Rota | Tela |
|---|---|
| `/aprender` | Início (aceita `?empresa=<slug>&voltar=<caminho>`) |
| `/aprender/cursos` | Cursos (`?q=&categoria=`, padrões omitidos, `useUrlFilters`) |
| `/aprender/cursos/{cursoSlug}` | Curso |
| `/aprender/cursos/{cursoSlug}/aulas/{aulaId}` | Aula |
| `/aprender/meu-aprendizado` | Meu aprendizado |
| `/aprender/**` (desconhecido) | "Conteúdo não encontrado" dentro da moldura |

- **Moldura** (`LearningShell`, `AppShell area="learning"`): a barra da Administração (logo Zaturno → hub, sem seletor
  de CRM), caminho "Zaturno › Aprender › …", menu **Início, Cursos, Meu aprendizado** e o grupo **Cursos** com um
  atalho por curso liberado (ícone do curso, ordem do painel). `layout.tsx`: sem sessão → `/sign-in`; sem perfil →
  "Acesso não liberado"; `error.tsx` no segmento.
- **Botão "Ajuda e treinamentos"** (`HelpButton`, barra de toda tela): dentro do CRM leva a
  `/aprender?empresa=<slug>&voltar=<caminho completo com a query string>` (lida do navegador no clique); na
  Administração e no hub leva a `/aprender` sem origem; dentro do Aprender fica marcado (`aria-current="page"`).

## Quem vê o quê (servidor, a cada consulta)

- Curso aparece se estiver **publicado**, tiver ao menos **uma aula publicada** e passar em `canSeeCourse`
  (empresa ativa vinculada liberada **E** perfil ativo liberado; `companyAccess = "all"` = todas as empresas ativas;
  Administrador vê todos). Só as aulas publicadas, na ordem do painel. `resolveStudentViewer` monta o `Viewer`.
- Curso inexistente, não publicado, não liberado, aula de outro curso/não publicada/de curso não liberado e id
  inválido dão **a mesma resposta**: 404 `NOT_FOUND` "Conteúdo não encontrado" (`studentNotFound`) e a mesma página
  (`StudentNotFound`). Nunca diz que o curso existe.
- Liberar/retirar vale na hora (sem sair e entrar). Pessoa sem curso liberado (ou sem empresa vinculada) vê o estado
  vazio **"Nenhum curso disponível para o seu perfil"**. Em "Visualizar como" os cursos seguem o perfil/empresas
  simulados, mas o **progresso é sempre o da pessoa logada** (`auth.userId`).
- Retirar o acesso **não apaga** o progresso: fica guardado e oculto, e reaparece como estava se o curso voltar.

## Início, Cursos, Curso, Aula, Meu aprendizado

- **Início** (título Aprender): bloco **"Ajuda para a tela <rótulo do menu>"** só se a empresa de `?empresa=` existir,
  estiver ativa e a pessoa tiver acesso (senão é ignorada em silêncio); a tela vem de `voltar` pelo prefixo mais longo
  de `COMPANY_NAV_ITEMS` (detalhe conta como a principal; sem nome: "…em que você estava"); aulas = as dos cursos
  liberados com a tela em `telas`; sem aula: "Ainda não há aula para esta tela. Veja os cursos abaixo.". `voltar` só vale
  se for caminho interno de `/<slug>` (`safeReturnPath`); inválido/ausente → o botão volta para `/<slug>`.
  **"Continue de onde parou"** = aula em andamento (não concluída) com o `updatedAt` mais recente;
  **"Comece por aqui"** só quando não há progresso em nenhum curso liberado (aula 1 do curso `boasVindas`; se não
  liberado/sem marca, a do primeiro curso). Com progresso mas nada em andamento nenhum dos dois aparece.
  **Destaque** (`ContinueCard`): cartão largo, capa 16:9 à esquerda (metade da largura; no celular, no topo e em largura
  total) e à direita rótulo em maiúsculas, título da aula (até 2 linhas), `curso · mm:ss` (duração 0: só o curso),
  "Quanto você já assistiu" + "N% assistido", barra e botão **Continuar**. "Comece por aqui" usa o mesmo layout, sem
  a linha do percentual nem a barra, com o botão **Começar a aprender**. Título e botão abrem a aula; a capa é só um
  atalho para o mouse (fora do teclado e do leitor de tela). Sem capa, aparece o espaço reservado da capa.
  **KPIs** animados (Aulas concluídas, Cursos concluídos, Minutos assistidos), cada um com título, número e o total
  ("de N aulas", "de N cursos", "de N min"; singular com 1), só sobre os cursos liberados. Cartões dos cursos (capa,
  ícone, aulas, duração, barra e situação).
- **Cursos**: busca "Buscar cursos e aulas" tolerante a erro de digitação (fuse.js: título/descrição do curso; título,
  descrição e aprendizados da aula) só sobre o liberado; filtro Categoria (`OptionTabs`: Todos + categorias **ativas**
  com curso liberado; categoria do endereço inexistente volta a Todos); com busca: "Aulas encontradas" + cursos delas e
  os que casam por título/descrição; vazio: "Nenhum curso encontrado" / "Tente outra palavra ou volte para Todos.".
- **Curso**: título e descrição; a linha de estatísticas `Categoria · N aulas · duração` (a categoria como cadastrada;
  sem categoria ou sem duração, a parte some sem separador sobrando; `courseStatsLine`). Cada aula da lista mostra a
  **descrição** (até 2 linhas) abaixo do título e a duração só no selo da capa; o menu da tela da aula, a busca e a ajuda
  de tela continuam compactos (`StudentLessonList showDescription` só nesta tela). "Progresso no curso" (X de Y aulas concluídas) e
  botão **Começar o curso** (nenhuma iniciada) / **Continuar** (primeira não concluída) / **Rever o curso** (todas
  concluídas, abre a primeira).
- **Aula**: `<video controls>` com URL assinada de ~6 h (só depois de confirmar que a pessoa vê o curso). Retoma da
  posição se ela parou entre 5 s e (duração − 10 s) e a aula não está concluída (aula concluída começa do início), com
  **"Assistir do início"**. Capítulos clicáveis (o atual marcado; sem capítulos o bloco some). **Marcar como
  concluída / Desmarcar conclusão** (otimista; se falhar volta com uma sacudida e toast). Ao concluir: aviso animado com
  a próxima aula, ou "Aula concluída! Você terminou este curso." (na última, o link é "Ver outros cursos"). "O que
  você vai aprender" e as aulas do curso com a atual marcada. URL expirada (erro de carregamento): pede nova URL e volta
  à posição; duas falhas seguidas ou aula sem arquivo: "Vídeo indisponível".
- **Meu aprendizado**: progresso de cada curso liberado, aulas concluídas dentro de um `Card` (mais recente primeiro,
  data e hora pt-BR; sem nenhuma, estado vazio com ícone `star`, "Nenhuma aula concluída ainda" e um botão calculado no
  navegador sobre o catálogo já carregado: **Continuar** na aula de "Continue de onde parou" se houver aula em andamento,
  senão **Começar a aprender** na de "Comece por aqui"; sem aula possível, sem botão) e
  **Recomeçar progresso** (confirmação "Recomeçar seu progresso?" / "Todas as aulas voltam para Não iniciada. Não dá
  para desfazer."; toast "Progresso recomeçado."). Só apaga o progresso dos cursos liberados agora.

## Regras de progresso (módulo puro `utils/student-progress.ts`, usado no servidor e no navegador)

- **Situação da aula**: sem registro ou nada assistido = Não iniciada; alguma parte = Em andamento; `concluida` =
  Concluída. Duração desconhecida/zero: sem conclusão automática, retomada nem minutos.
- **Conclusão automática** quando o `maisAdianteSegundos` **cruza** 90% da duração; só o cruzamento conclui (depois de
  "Desmarcar conclusão" o ponto mais adiante continua além dos 90% e a próxima gravação não conclui de novo). Voltar o
  vídeo ou gravar a posição nunca desfaz a conclusão; só "Desmarcar conclusão".
- **Percentual do curso**: 100% só com todas as aulas concluídas; antes, assistido ÷ duração total, para baixo, no
  máximo 99%. **Minutos assistidos**: aula concluída conta inteira, as demais até o ponto mais adiante; minutos inteiros
  para baixo.
- **Percentual assistido da aula** (`lessonWatchedPercent`, `percentAssistido` das referências de aula): o ponto mais
  adiante sobre a duração, para baixo, no máximo 99% (concluída = 100; duração 0 = 0). **Totais dos KPIs**
  (`homeStats`: `aulasTotal`, `cursosTotal`, `minutosTotal`): aulas e cursos liberados e a soma das durações das aulas
  em minutos inteiros para baixo (duração 0 não entra). `completedEmptyAction` decide o botão do estado vazio de
  "Aulas concluídas" com `pickContinue` e `pickStartHere`.
- **Gravação** (`PUT /api/learning/me/progress/{aulaId}`): posição e ponto mais adiante, limitados a `[0, duração]`;
  idempotente por `{userId, aulaId}` (upsert atômico `findOneAndUpdate` com `$max` no ponto mais adiante e retorno do
  estado anterior; conclusão por atualização condicional `concluida ≠ true`) — duas abas valem o maior ponto e a
  auditoria não se repete. O player (`useLessonPlayer`) grava a cada 10 s tocando, ao pausar, ao terminar e ao sair da
  página (`fetch` com `keepalive`, a única chamada fora do axios); abrir a aula e sair sem tocar não grava.

## API (global, sessão, Zod, `ApiResponse`; sem `learning.manage`; 401 sem login)

`/api/learning/me/`: `catalog` (GET), `home?empresa=&tela=` (GET), `completed` (GET), `courses/{slug}` (GET),
`courses/{slug}/lessons/{aulaId}` (GET, com a URL assinada do vídeo), `progress/{aulaId}` (PUT),
`progress/{aulaId}/complete` e `…/uncomplete` (POST), `progress/reset` (POST). Não é API pública por token (sem OpenAPI).

## Código

`src/features/learning/`: `student-types.ts`; `services/student-{viewer,access,catalog,home,progress-service}.ts`
(`student-access` = verificações leves das gravações, sem montar o catálogo); `schemas/student.schema.ts`;
`utils/{student-progress,help-origin,student-search,student-filters,student-labels,student-cache}.ts`;
`hooks/{student-api,useStudentQueries,useStudentMutations,useStudentRealtime,useStudentFilters,useLessonPlayer}.ts`
(chaves `studentKeys`, raiz própria `learning-student`); `components/student/*`. Reaproveita `canSeeCourse`, `CRM_SCREENS`,
`AnimatedNumber`, `OptionTabs`, `useUrlFilters`, `CourseCover` e o storage do painel.

## Auditoria, logs e tempo real

- `recordAudit` sem empresa, entidade `ProgressoAprender`: `INICIAR`, `CONCLUIR` (`origem` manual/automatica) e
  `RECOMECAR` (`aulasApagadas`; não audita se nada foi apagado). Desmarcar e posições: só log Pino.
- Canal privado **global** `private-learning-catalog` (qualquer usuário autenticado), evento `learning-catalog-updated`
  com `{ tipo, cursoId? }` — o mesmo `publishLearningEvent` do painel publica nos dois canais, então publicar/arquivar/
  excluir curso, ordem, aulas, acesso (painel e Perfis) e exclusão de perfil chegam aos alunos. O cliente invalida as
  consultas `learning-student` e refaz ao (re)assinar. O progresso **nunca** trafega no canal.

## Limitações conhecidas

- Ativar/desativar perfil ou empresa e mudar os vínculos de uma pessoa (Usuários) **não** avisam em tempo real: o
  servidor já resolve a visibilidade a cada consulta e a tela refaz ao voltar o foco ou ao reconectar.
- "Comece por aqui" e "Continue de onde parou" seguem a regra literal: quem já concluiu aulas mas não tem nenhuma em
  andamento vê só os cartões dos cursos.
- O vídeo é servido por URL assinada (~6 h); a revogação do acesso vale nas próximas consultas, não derruba uma URL já
  emitida.
- Os cursos do lançamento não têm semente nem migração: o administrador cadastra pelo painel.

## Abas com caminho próprio (ZC-27)

Na administração, a lista tem as abas **Cursos** e **Categorias** em segmentos estáticos (`/administracao/cursos/cursos|categorias`, ZC-27, porque a tela do curso ocupa `[slug]`; `cursos` e `categorias` entram em `RESERVED_COURSE_SLUGS`) e a tela do curso tem **Dados, Aulas e Acesso** em `/administracao/cursos/{endereco}/<aba>`. Ver [abas-com-caminho-proprio.md](../abas-com-caminho-proprio.md).
