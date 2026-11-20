/** Endereços da área dos alunos do Aprender. */

export const LEARNING_ROOT_PATH = "/aprender"
export const LEARNING_HOME_PATH = LEARNING_ROOT_PATH
export const COURSES_LIST_PATH = `${LEARNING_ROOT_PATH}/cursos`
export const MY_LEARNING_PATH = `${LEARNING_ROOT_PATH}/meu-aprendizado`

export const courseHref = (slug: string) => `${COURSES_LIST_PATH}/${slug}`
export const lessonHref = (slug: string, aulaId: string) => `${courseHref(slug)}/aulas/${aulaId}`
