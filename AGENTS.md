# FirstPatch contributor guide

Help new contributors find approachable GitHub issues. Keep the extension and services independently buildable.

## Boundaries
- frontend/ owns the WXT Chrome MV3 popup, React and Tailwind. Keep browser permissions minimal.
- backend/app/main.py defines FastAPI routes. Keep discovery and profile logic separate. Celery tasks live in backend/app/worker.py.
- Use HTTPX on the server. Never bundle credentials into the extension or log tokens. Public data only until explicit OAuth consent is implemented.
- Validate external input with Pydantic. Keep search filters server-controlled and respect GitHub rate limits.
- Use SQLAlchemy and Alembic for PostgreSQL changes. Review migrations before applying them. Redis is disposable in development.

## Workflow
- Use Python 3.13 or 3.14 with uv in backend/, strict TypeScript in frontend/ and pnpm 10.34.10. Run commands from the repository root. Use npx.cmd pnpm@10.34.10 in place of pnpm on Windows if needed.
- Keep pnpm-lock.yaml, backend/uv.lock and the exported backend/requirements.txt synchronized. Exclude generated output and local secrets.
- Run pnpm test and pnpm build before handing off changes. Use injected GitHub fixtures in tests.
- Run docker compose config --quiet after infrastructure changes. Check the popup manually after UI changes.
- Update README.md for setup, API or behavior changes. Clearly identify features still in development.
