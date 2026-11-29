# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

# Land Property Registry with AI Review

## Goal
Web app where a landowner registers an agricultural property (photo, area,
location, crop type, description) and a registry officer reviews it.
AI reviews each submission and produces a summary for the human reviewer:
extracted fields, photo analysis, market-rate estimate, flags, cited sources,
uncertainty, and a suggested status (READY / NEEDS_REVIEW / REJECT).
The human always makes the final decision.

## Stack
- Backend: Java (latest LTS), Spring Boot, Spring Data JPA, Spring Security, Flyway
- AI: Spring AI (tool calling, structured output, vector store, multimodal);
  model provider behind an interface so it can be Amazon Bedrock or an API
- DB: PostgreSQL + PostGIS (geometry) + pgvector (RAG embeddings)
- Storage: S3 for photos and documents (local MinIO or filesystem in dev)
- Frontend: Angular + TypeScript (standalone components, strict mode), Leaflet map
- Tests: JUnit 5 + Testcontainers (backend), Jasmine/Jest (frontend)
- Deploy target: AWS (see /docs/architecture.md)

## Rules
- Check current stable versions of all dependencies before adding them; pin them.
- Layers: controller -> service -> repository. DTOs at the API boundary, never entities.
- Validate all inputs (Bean Validation); return consistent error JSON (ProblemDetail).
- All LLM outputs must be structured JSON validated against a schema.
  On invalid output: retry once, then mark the result NEEDS_REVIEW.
- Every AI result stores: model name, prompt version, confidence per field,
  sources used, and warnings. Missing information must be shown, never guessed.
- Prompts live in src/main/resources/prompts/ with a version in the filename.
- No secrets in code or git. Use env vars locally and AWS Secrets Manager in prod.
- Log with correlation IDs; never log personal data or full prompts in prod.
- Small commits, one feature per commit. Run build + tests before saying a task is done.

## Commands
- Backend: ./mvnw verify
- Frontend: npm ci && npm test && npm run build
- Local infra: docker compose up -d

## Current state
- Greenfield: only `pom.xml` (Spring Boot 4.2.0, Java 25, Spring AI 2.1.0, AWS SDK BOM 2.59.10)
  exists. No `src/`, `docker-compose.yml`, frontend, or `/docs/architecture.md` yet; the commands
  above apply once those are created. Frontend is planned as a separate Angular app.
- Dependency versions are pinned as properties in `pom.xml`; Spring Boot manages Testcontainers,
  Hibernate, Flyway, Jackson and JTS versions.

## Single tests
- Backend: `./mvnw test -Dtest=ClassName#method` (unit); `./mvnw verify -Dit.test=ClassName` (integration)
