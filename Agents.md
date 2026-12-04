# AGENTS.md

Instructions for AI coding assistants working in this repository. Read this file before making changes. If a user request conflicts with these rules, ask before proceeding.

## 1. Project Overview

- Small Persian-language (RTL) React SPA/MVP with a three-day development timeline.
- Stack: React 19, TypeScript ~6.0, Vite 8, plain CSS Modules, `lucide-react` icons, and Vazirmatn via `@fontsource`.
- Package manager: npm (`package-lock.json`). Do not switch to pnpm/yarn or edit the lockfile by hand.
- The app is still a scaffold: `src/App.tsx` renders an empty fragment. There is no router, data layer, or test suite yet. Do not invent features or architecture that were not requested.

## 2. Build and Test Commands

Run all commands from the repository root.

- Install dependencies: `npm ci`
- Start dev server: `npm run dev`
- Type-check: `npx tsc -b`
- Lint: `npm run lint`
- Production build (type-check + bundle): `npm run build`
- Preview production build: `npm run preview` (run after `npm run build`)

Verification rules:

- There is no test runner configured (no `test` script, no Vitest/Jest). Do not claim tests pass, and do not add test tooling without approval.
- Minimum verification after a code change: `npm run lint` and `npm run build` must both exit successfully.
- For UI changes, also run `npm run dev` and check the result in a browser at mobile (~360px) and desktop widths, including RTL layout.
- `dist/` is generated and gitignored. Never edit it by hand.

## 3. Project Structure

```text
.
├─ index.html              # Vite entry document
├─ vite.config.ts          # Vite config (React plugin only)
├─ tsconfig.json           # Solution file referencing app/node configs
├─ tsconfig.app.json       # Compiler options for src/
├─ tsconfig.node.json      # Compiler options for vite.config.ts
├─ eslint.config.js        # Flat ESLint config
├─ public/                 # Static assets served from /
├─ src/
│  ├─ main.tsx             # React root; imports global CSS
│  ├─ App.tsx              # Root/composition component
│  ├─ App.css              # Global base styles
│  ├─ index.css            # Font/token imports and global reset
│  └─ styles/
│     └─ variables.css     # Design tokens (colors, spacing, radius, font)
└─ dist/                   # Build output (generated, gitignored)
```

- Put new components in `src/components/` and co-locate each component's styles as `<Name>.module.css` next to `<Name>.tsx`.
- Keep `App.tsx` as the composition root rather than a place for large feature implementations.
- There are no path aliases; use relative imports.

## 4. General Principles

- Implement only what is explicitly requested.
- Prefer simple, readable, maintainable solutions over clever abstractions.
- Avoid overengineering. This is a small MVP with a three-day development timeline.
- Don't introduce unnecessary dependencies, libraries, or architectural patterns.
- Don't make unrelated changes while implementing a task.

## 5. Implementation Workflow

- Work on one component or one logically cohesive task at a time.
- Before making changes, briefly inspect the relevant existing code.
- Keep changes limited to files directly related to the task.
- Don't proceed to additional components or features unless explicitly asked.
- Don't commit or push changes.
- After editing, run the checks in section 2 and fix failures caused by your change.

## 6. Code Conventions

- Use function components; no class components. The JSX runtime is automatic, so do not import React just for JSX.
- `verbatimModuleSyntax` is enabled: use `import type { Foo } from '...'` for type-only imports.
- `noUnusedLocals` and `noUnusedParameters` are enabled: remove dead code and unused parameters.
- `erasableSyntaxOnly` is enabled: avoid runtime TypeScript constructs such as `enum`, `namespace`, and constructor parameter properties. Use union types and `const` objects instead.
- `strict` is not enabled in `tsconfig.app.json`. Do not rely on it; write null-safe code and handle missing values explicitly.
- Avoid `any` unless genuinely unavoidable. Type component props and external data explicitly.
- Use PascalCase for components and types, camelCase for variables and functions, and the `useX` prefix for hooks.
- Keep state local. Don't add state-management libraries, custom hooks, utilities, or wrappers until reuse is proven.
- Keep components focused, but don't split components unnecessarily.
- Use semantic HTML and accessible controls: labels for inputs, `type="button"` for non-submit buttons, and meaningful `alt` text.
- Render Persian UI copy. Keep user-facing strings inside components unless a feature clearly needs shared constants.

## 7. Styling and RTL

- Use plain CSS Modules for component styles and the existing CSS variables/design tokens from `src/styles/variables.css`.
- Keep global styles in `src/index.css` and `src/App.css`; do not add component selectors there.
- Prefer existing tokens (`--color-*`, `--spacing-*`, `--radius-*`, `--font-family`) over hardcoded values.
- Maintain an RTL layout. Prefer logical properties (`margin-inline`, `padding-inline`, `inset-inline`) over `left`/`right`.
- `body` already has `direction: rtl`. `index.html` still declares `lang="en"`; set it to `fa` when that file is touched.
- Vazirmatn (weights 400/500/600/700) is loaded locally through `@fontsource` in `index.css`. Do not add CDN fonts or another font package.
- Prioritize responsive, mobile-first design. The app has a 320px minimum width; test around 360px, 768px, and desktop.
- Avoid excessive rounded corners, shadows, gradients, and decorative effects. Reuse the existing radius tokens.
- Don't introduce Tailwind, a component library, CSS-in-JS, or inline styles for static styling.
- Use `lucide-react` for icons instead of ad-hoc SVGs or new icon packages.

## 8. Dependencies and Configuration

- Check whether existing dependencies can solve the problem before adding new ones.
- Ask before installing additional dependencies.
- Don't replace existing technologies or configuration (Vite, TypeScript, ESLint, React) without approval.
- Don't modify `dist/`, `node_modules/`, or `package-lock.json` manually.
- Keep changes to `vite.config.ts`, `tsconfig*.json`, and `eslint.config.js` minimal and directly related to the task.

## 9. Data and Security

- Treat API responses, URL parameters, and all user-generated content as untrusted.
- Render user-provided text as text through JSX interpolation. Never use `dangerouslySetInnerHTML` or `innerHTML`.
- Validate and normalize external data at the boundary before rendering it.
- Never put secrets in client code. Any `VITE_*` environment variable is shipped to the browser.
- Don't log tokens, credentials, or personal data.

## 10. Decision Making

- Don't silently make significant architectural or product decisions.
- If requirements are ambiguous, ask before implementing.
- For minor implementation details, use reasonable judgment and keep the solution simple.
- Don't invent requirements or features.

## 11. After Each Task

Provide a short summary containing:

- What was implemented.
- Which files were created or modified.
- Any important implementation decisions.
- Anything incomplete or requiring attention.

Do not claim something works unless you have verified it through the checks in section 2.

## 12. Scope and Safety

- Never remove existing functionality unless explicitly requested.
- Never overwrite user work without understanding its purpose.
- Don't modify `README.md` or `AI-LOG.md` unless explicitly asked.
- Don't edit generated build output or dependencies (`dist/`, `node_modules/`).
- Treat external data and user-generated content as untrusted.
- Render user-provided text as text; never inject it as HTML.
