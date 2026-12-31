# Arquitetura do MVP

## Componentes

- **Control Plane API**: Fastify + TypeScript, autenticação JWT para operadores e credenciais de dispositivo para agentes.
- **Persistência**: PostgreSQL com tenancy em todas as tabelas e fila de jobs atômica.
- **Endpoint Agent**: binário Go para Windows, macOS e Linux; enroll, heartbeat, long-polling e execução de operations allowlisted.
- **Console Web**: Next.js + TypeScript para inventário, jobs, alertas e auditoria.
- **Observability**: logs estruturados, métricas de heartbeat e rastros de auditoria.

## Árvore

```text
apps/api     Control plane e testes de integração
apps/web     Console web
agent        Endpoint agent Go
db           Schema PostgreSQL
docs         Arquitetura, contratos, ADRs e runbook
```

## Fluxos

1. Um administrador cria um enrollment token.
2. O agente envia o token a `POST /v1/enroll` e recebe `device_id` e `device_secret`.
3. O agente envia heartbeat e telemetria com `Authorization: Bearer <device_secret>`.
4. Um operador cria um job estruturado. Jobs de alto impacto ficam `pending_approval`.
5. Após aprovação, o job entra na fila `queued`.
6. O agente faz long-polling, executa somente operations allowlisted e envia o resultado.
7. O control plane atualiza o job e registra o ato na trilha de auditoria.

## Isolamento e segurança

- Todo recurso pertence a um `tenant_id`; consultas de usuários não atravessam tenants.
- Segredos são armazenados como hash; o valor cru é retornado apenas no enroll ou rotation.
- Jobs não executam shell. Payloads são JSON limitado e operations são allowlisted.
- `script.run` e `service.status` exigem aprovação e só podem ser executados pelo agente em modo mock no MVP.
- Inputs são validados com schemas Fastify e limites de tamanho.
