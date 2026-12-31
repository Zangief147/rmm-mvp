# Contratos de API

Base local: `http://localhost:3001/v1`.

## Autenticacao

- Operadores: `POST /auth/login` com `email` e `password`; retorna JWT de 15 minutos.
- Agentes: `Authorization: Bearer <device_secret>` apos enroll.
- Roles: `viewer` le, `operator` le e cria jobs, `admin` gerencia usuarios, aprovacoes e revogacao.

## Endpoints

| Metodo | Caminho | Autenticacao |
| --- | --- | --- |
| POST | `/enrollment-tokens` | admin |
| POST | `/enrollment-tokens/:id/revoke` | admin |
| POST | `/enroll` | enrollment token |
| POST | `/auth/login` | publica |
| GET | `/me` | usuario |
| GET | `/users` | admin |
| POST | `/users` | admin |
| GET | `/devices` | usuario |
| POST | `/devices/:id/revoke` | admin |
| POST | `/devices/:id/rotate-secret` | admin |
| GET | `/jobs` | usuario |
| POST | `/devices/:id/jobs` | operator ou admin |
| POST | `/jobs/:id/approve` | admin |
| GET | `/alerts` | usuario |
| POST | `/alert-rules` | admin |
| GET | `/audit` | admin |
| GET | `/overview` | usuario |
| POST | `/agent/heartbeat` | dispositivo |
| GET | `/agent/jobs` | dispositivo |
| POST | `/agent/jobs/:id/result` | dispositivo |

## Lifecycle e migrations

- Revogar um dispositivo cancela jobs `queued` e `pending_approval`; jobs `running` exigem tratamento manual.
- Users são criados pelo admin com role `admin`, `operator` ou `viewer`; emails duplicados retornam `409`.
- Migrations são versionadas em `schema_migrations` e aplicadas na inicialização. A trigger de auditoria imutável é aplicada por padrão; `AUDIT_IMMUTABLE=false` desativa para testes.

## Job

```json
{
  "operation": "disk.check",
  "payload": {"warning_percent": 90},
  "timeout_ms": 30000
}
```

Operations no MVP: `system.info`, `disk.check`, `mock.echo`, `service.status`, `script.run`.
`service.status` e `script.run` sempre requerem aprobacao. Status: `pending_approval`, `queued`, `running`, `succeeded`, `failed`, `timed_out`, `rejected`.

## Resultado do agente

```json
{
  "status": "succeeded",
  "exit_code": 0,
  "stdout": "{\"disk_percent\":42}",
  "stderr": ""
}
```
