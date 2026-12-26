# Frontend Guidelines

**Status:** Active baseline.

## Rendering and organization

- Use Next.js App Router.
- Prefer Server Components for static/server-rendered composition.
- Use Client Components for interactive state, browser APIs, and client-only libraries.
- Organize code around features/domains and keep route files focused on composition.
- Avoid premature global state.

## State ownership

| State | Preferred location |
|---|---|
| Shareable filters, tabs, pagination | URL/search params |
| Server data | API + TanStack Query + `openapi-typescript` / `openapi-fetch` |
| Form input | React Hook Form + Zod |
| Local interaction state | component |
| Authentication/session | `HttpOnly` cookie session (`credentials: "include"`) |
| Live presence/connection state | TanStack Query polling or SSE (for **Support Chat**) |

## API and data

- Use generated API types and one typed API client.
- Do not duplicate endpoint paths or DTOs in components.
- TypeScript types do not validate runtime responses.
- Do not put provider secrets or privileged authorization in browser bundles.
- Do not use static fixtures as production data.

## UX quality

Every data-driven view should handle loading, empty, error, and success states. Forms need validation feedback and accessible labels. Interactive controls must support keyboard navigation and sensible focus behavior.

## Examination UX

- Server owns attempt state, deadlines, accepted answers, scoring, and submission.
- Show save/pending/failed states honestly.
- Handle retry, duplicate submission, connection loss, and expiration.
- Do not imply an answer is saved until the server confirms it.
- Use idempotent submit semantics and recoverable attempt state.

## UI System, Design Tokens, and Motion

- **UI & Icons**: Use `shadcn/ui` (Tailwind CSS v4 + Radix primitives) and `pulsoicon-react` for icons.
- **Animations**: Use **GSAP** for interactive transitions and effects (respecting `prefers-reduced-motion`).
- **Color Palette (Forest / Sage / Mint / Dew)** — aligned to the approved HTML reference (adjust layout positions as needed; **never** copy static mock data):
  - **Light mode**: canvas `#F1F8EE` (subtle dot-grid), surface `#FFFFFF`, soft surface `#E8FFD7`, text `#1B2E20` / `#4B6B53` / `#6C8A74`, primary accent `#3E5F44` (hover `#2F4934`, soft `#5E936C`).
  - **Dark mode**: canvas `#0D1410`, surface `#1D2D23`, soft surface `#283E30`, text `#E8FFD7` / `#93DA97` / `#7EB587`, primary accent `#5E936C` (hover `#4C7B58`, soft `#93DA97`).
- **Typography**: `Plus Jakarta Sans` (headings/display) and `Inter` (body).

## Math & LaTeX rendering (project-wide directive)

- All text involving math, formulas, equations, variables, Greek symbols, subscripts, or technical notation must use LaTeX (`\(...\)` inline, `\[...\]` display) in stored content, API payloads, prompts, and UI copy.
- Always render math-capable text (lesson titles, summaries, prompts, choices, explanations, flashcards, recommendations, trail entries, exam titles, and table cells) with `<MathText>` (`apps/web/components/content/MathText.tsx`) rather than plain JSX strings.
- Standalone HTML previews must use KaTeX auto-render configured for `\[...\]`, `\(...\)`, and `$$...$$`.
- The lesson editor uses `normalizeMath` from `components/content/math-segments.ts` on save. `MathText` uses the same detection for existing undelimited formulas. Use explicit delimiters for ambiguous text such as a single Latin variable, complex expressions, or multiword units. Keep code and numerical grading keys literal.

## Testing

Use **Vitest + React Testing Library** for component/exam-UX state tests and **Playwright** for critical end-to-end journeys (auth, **Program** registration, **Formal Exam** submit/expiry, **Payment Proof** upload). Keep test fixtures clearly separate from production data.
