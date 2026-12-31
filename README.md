# RMM MVP

MVP multi-tenant de Remote Monitoring and Management inspirado em ferramentas como Atera.

## Componentes

- **API de control plane**: Fastify + TypeScript + PostgreSQL.
- **Agente de endpoint**: Go multiplataforma com enroll, heartbeat, long-polling e modo mock.
- **Console web**: Next.js + React + TypeScript.
- **Segurança**: RBAC, tenancy, allowlist de operations, aprovação de alto impacto, rate limiting e auditoria.

## Início rápido

```bash
cp .env.example .env
# Preencha os segredos em .env
docker compose up --build
```

- Console: `http://localhost:3000`
- API: `http://localhost:3001`

O agente do Compose entra em modo mock e não executa shell arbitrário.

## Documentação

- [Arquitetura](docs/architecture.md)
- [Contratos de API](docs/api-contracts.md)
- [Protocolo da orquestração](docs/multi-agent-protocol.md)
- [Runbook](docs/runbook.md)
- [Limitações e caminho para produção](docs/limitations.md)

## Verificações

```bash
npm test
npm run typecheck
npm run build
```
