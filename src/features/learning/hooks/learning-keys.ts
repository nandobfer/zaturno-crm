export const learningKeys = {
    all: ["learning"] as const,
    categories: () => ["learning", "categories"] as const,
    courses: () => ["learning", "courses"] as const,
    course: (slug: string) => ["learning", "course", slug] as const,
    lessons: (slug: string) => ["learning", "lessons", slug] as const,
    accessOptions: () => ["learning", "access-options"] as const,
    roleCourses: (roleId: string) => ["learning", "role-courses", roleId] as const,
}

/** Consultas da área dos alunos: raiz própria, separada do painel (`learningKeys`). */
export const studentKeys = {
    all: ["learning-student"] as const,
    catalog: () => ["learning-student", "catalog"] as const,
    homeAll: () => ["learning-student", "home"] as const,
    home: (empresa: string | null, tela: string | null) => ["learning-student", "home", empresa ?? "", tela ?? ""] as const,
    course: (slug: string) => ["learning-student", "course", slug] as const,
    lesson: (slug: string, aulaId: string) => ["learning-student", "lesson", slug, aulaId] as const,
    completed: () => ["learning-student", "completed"] as const,
}
