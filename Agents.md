# Agent Guidelines

## 1. General Principles
- Implement only what is explicitly requested.
- Prefer simple, readable, maintainable solutions over clever abstractions.
- Avoid overengineering. This is a small MVP with a three-day development timeline.
- Don't introduce unnecessary dependencies, libraries, or architectural patterns.
- Don't make unrelated changes while implementing a task.

## 2. Implementation Workflow
- Work on one component or one logically cohesive task at a time.
- Before making changes, briefly inspect the relevant existing code.
- Keep changes limited to files directly related to the task.
- Don't proceed to additional components or features unless explicitly asked.
- Don't commit or push changes.

## 3. Code Quality
- Use React, TypeScript, and plain CSS Modules.
- Avoid `any` unless genuinely unavoidable.
- Prefer clear names and straightforward component structures.
- Avoid unnecessary custom hooks, utilities, wrappers, and abstractions.
- Keep components focused, but don't split components unnecessarily.
- Reuse existing code and design tokens where appropriate.

## 4. Styling
- Use the existing CSS variables and design system.
- Use Vazirmatn as the primary font.
- Maintain RTL layout and Persian-language support.
- Prioritize responsive design, especially mobile.
- Avoid excessive rounded corners, shadows, gradients, and decorative effects.
- Don't introduce Tailwind or a component library.

## 5. Dependencies
- Check whether existing dependencies can solve the problem before adding new ones.
- Ask before installing additional dependencies.
- Don't replace existing technologies or configuration without approval.

## 6. Decision Making
- Don't silently make significant architectural or product decisions.
- If requirements are ambiguous, ask before implementing.
- For minor implementation details, use reasonable judgment and keep the solution simple.
- Don't invent requirements or features.

## 7. After Each Task
Provide a short summary containing:
- What was implemented.
- Which files were created or modified.
- Any important implementation decisions.
- Anything incomplete or requiring attention.

Do not claim something works unless you have verified it through appropriate checks.

## 8. Scope and Safety
- Never remove existing functionality unless explicitly requested.
- Never overwrite user work without understanding its purpose.
- Don't modify README.md or AI-LOG.md unless explicitly asked.
- Treat external data and user-generated content as untrusted.
- Render user-provided text as text; never inject it as HTML.
