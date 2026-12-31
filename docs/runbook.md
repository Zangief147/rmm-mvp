# Runbook do MVP

## Pré-requisitos

- Docker com Compose.
- Node.js 22 e Go 1.27 para desenvolvimento local.
- `jq` para os exemplos com curl.

## Configuração local

```bash
cp .env.example .env
```

Preencha em `.env`:

- `POSTGRES_PASSWORD`
- `JWT_SECRET`
- `BOOTSTRAP_ADMIN_PASSWORD`
- `BOOTSTRAP_ENROLLMENT_TOKEN`
- `BOOTSTRAP_ADMIN_EMAIL`

Gere valores aleatórios, por exemplo com `openssl rand -hex 32` e `openssl rand -base64 32`. Nunca commite `.env`.

Para os exemplos com curl, exporte as variáveis do arquivo:

```bash
set -a; source .env; set +a
```

## Subir com Docker Compose

```bash
docker compose up --build
```

- Console: `http://localhost:3000`
- API: `http://localhost:3001`
- PostgreSQL: somente na rede interna do Compose.
- Agente: executa em `MOCK_MODE=true` e faz enroll automaticamente.

Acompanhe logs com `docker compose logs -f api agent`.

## Login e inventário

```bash
export API=http://127.0.0.1:3001/v1
TOKEN=$(curl -s -X POST "$API/auth/login" \
  -H 'Content-Type: application/json' \
  -d "{\"email\":\"$BOOTSTRAP_ADMIN_EMAIL\",\"password\":\"$BOOTSTRAP_ADMIN_PASSWORD\"}" \
  | jq -r .token)

curl -s "$API/devices" -H "Authorization: Bearer $TOKEN" | jq
```

## Disparar uma operação

```bash
DEVICE_ID=$(curl -s "$API/devices" -H "Authorization: Bearer $TOKEN" | jq -r '.[0].id')

curl -s -X POST "$API/devices/$DEVICE_ID/jobs" \
  -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"operation":"disk.check","payload":{"warning_percent":90}}' | jq
```

O agente mock executa a operation e envia o resultado. Consulte:

```bash
curl -s "$API/jobs" -H "Authorization: Bearer $TOKEN" | jq
```

Para `service.status` ou `script.run`, o job começa `pending_approval`; um admin chama `POST /v1/jobs/:id/approve` antes do agente receber o job.

## Validar auditoria

```bash
curl -s "$API/audit" -H "Authorization: Bearer $TOKEN" | jq
```

Os eventos esperados incluem `device.enrolled`, `job.created`, `job.approved` e `job.finished`.

## Testes

```bash
npm test
npm run typecheck
npm run build
npm audit --omit=dev
```

## Agente manual

Com a API rodando:

```bash
cd agent
CONTROL_PLANE_URL=http://127.0.0.1:3001 \
ENROLLMENT_TOKEN="$BOOTSTRAP_ENROLLMENT_TOKEN" \
MOCK_MODE=true \
go run .
```

O estado local é gravado de forma atômica em `rmm-agent.state.json` com permissões `0600`.

## Produção

As migrations são versionadas e aplicadas na inicialização. A trigger de auditoria imutável é aplicada por padrão; use `AUDIT_IMMUTABLE=false` somente em testes. Siga `docs/limitations.md` antes de expor qualquer endpoint.
