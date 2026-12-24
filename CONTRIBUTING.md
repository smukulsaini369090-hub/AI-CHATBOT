# Contributing to Nexus AI 3D

Thank you for helping improve **Nexus AI 3D**!

## Development Workflow
1. Fork and branch from `main` using a clear prefix (`feat/`, `fix/`, `docs/`, `chore/`).
2. Run `npm install` and copy `.env.example` to `.env.local` (never commit real secrets).
3. Make focused changes with zero placeholders or `any` types.
4. Run all verification gates before opening a pull request:
   ```bash
   npm run typecheck
   npm run lint
   npm run test
   npm run build
   ```

## Security Guidelines
- Do not commit `.env*`, keys, tokens, or personal data.
- Keep `sandbox="allow-scripts allow-forms allow-modals"` on the Artifact iframe — never add `allow-same-origin`.
- Validate every API boundary with Zod schemas in `src/lib/utils/validators.ts`.
