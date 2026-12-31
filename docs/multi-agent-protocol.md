# Protocolo da orquestração de engenharia

Papeis: `orchestrator`, `coder`, `reviewer`, `security`.

## Envelope

```json
{
  "version": "1.0",
  "trace_id": "uuid",
  "task_id": "uuid",
  "from": "orchestrator",
  "to": "coder",
  "contract_refs": ["docs/api-contracts.md"],
  "acceptance_criteria": ["criterion"]
}
```

## Revisão

```json
{
  "task_id": "uuid",
  "from": "reviewer",
  "to": "orchestrator",
  "decision": "APROVADO",
  "findings": [
    {"severity": "BLOCKER", "file": "path", "issue": "description"}
  ]
}
```

`decision` só pode ser `APROVADO` quando não há `BLOCKER` ou `MAJOR` aberto. O orquestrador permite no máximo três iterações automáticas; depois escalona para revisão humana. Mudanças em autenticação, RBAC ou contratos exigem testes e documentação na mesma iteração.
