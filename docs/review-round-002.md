# Review round 002

## Orquestrador

Melhorias focadas em restart, lifecycle de credenciais, RBAC, auditoria e persistência do agente.

## Revisor e segurança

| Severidade | Achado | Correção |
| --- | --- | --- |
| BLOCKER | Schema falhava no segundo start | Migrations versionadas em `schema_migrations`, com baseline para bancos existentes e testes de restart/upgrade |
| MAJOR | Auditoria imutável não era aplicada automaticamente | `migrateAuditImmutable` executado na inicialização por padrão, com configuração explícita |
| MAJOR | Faltavam revogação de enrollment token e gestão de usuários | Endpoints admin adicionados, com schemas, isolamento entre tenants e auditoria |
| MAJOR | Revogar dispositivo deixava jobs na fila | Jobs `queued` e `pending_approval` são `rejected`; teste valida o comportamento |
| MINOR | Logs de erro usavam `console.error` | Logs estruturados via Fastify |
| MINOR | Estado do agente era gravado diretamente | Escrita atômica com arquivo temporário, `fsync` e modo `0600` |

## Verificação

- `npm test`: 8 testes TypeScript e testes Go aprovados.
- `npm run typecheck` e `npm run build`: aprovados.
- `npm audit --omit=dev`: 0 vulnerabilidades.
- `go vet ./...` e `go test ./...`: aprovados.
- `docker-compose.yml`: YAML validado; daemon Docker continua indisponível para build de imagens.

Decisão: **APROVADO**.
