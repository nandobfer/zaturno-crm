# Domain Docs

How the engineering skills should consume this repo's domain documentation when exploring the codebase.

## Before exploring, read these (in order)

1. `.specify/memory/constitution.md` — the project constitution; prevails over every other guide.
2. `aicontext/README.md` — the map; points at every context guide.
3. `aicontext/use-sempre-que-desenvolver.md` — always-on dev rules (company by slug, `companyId` filter, 404).
4. `aicontext/use-diretrizes-do-projeto.md` — architecture and technical decisions.
5. Any `aicontext/modules/<module>.md` relevant to the area you're about to work in.

This repo has no `CONTEXT.md`, `CONTEXT-MAP.md`, or `docs/adr/`. The `aicontext/` tree is the source of domain truth — treat `aicontext/README.md` as the CONTEXT-MAP and `aicontext/modules/*.md` as the per-context CONTEXT files.

WhatsApp messaging and campaign dispatch are **in development**: the external WhatsApp integration was removed and will be rebuilt inside the product (see `aicontext/modules/conversations.md` and `campaigns.md`).

## File structure

Multi-context via `aicontext/`:

```
/
├── AGENTS.md                       ← normative rules for any AI
├── .specify/memory/constitution.md ← project constitution
└── aicontext/
    ├── README.md                   ← the map (read first)
    ├── use-sempre-que-desenvolver.md
    ├── use-diretrizes-do-projeto.md ← architecture & technical decisions (technical decisions)
    └── modules/
        ├── permissions.md
        └── ...                      ← one file per business module
```

## Use the docs' vocabulary

When your output names a domain concept (in an issue title, a refactor proposal, a hypothesis, a test name), use the term as defined in the relevant `aicontext/` guide. In particular: "empresa", `companyId`, `companies`, `slug` — never "tenant". User-facing text (errors, empty states, messages) stays in pt-BR per AGENTS.md.

If the concept you need isn't documented yet, that's a signal — either you're inventing language the project doesn't use (reconsider) or there's a real gap (note it and, if you change a module, document it).

## When you change a module

If a change alters the behavior, flow, or contract of a feature in `src/features`, update the matching `aicontext/modules/<module>.md` (per AGENTS.md §4).

## Architectural decisions

No `docs/adr/` directory exists. Architectural decisions live in `aicontext/use-diretrizes-do-projeto.md` and, at governance level, in the constitution. If your output contradicts a documented decision, surface it explicitly rather than silently overriding:

> _Contradicts the decision in `use-diretrizes-do-projeto.md` about X — but worth reopening because…_
