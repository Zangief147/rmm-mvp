# ADR 0004: Jobs estruturados com allowlist

## Status

Aceito

## Contexto

Execução remota arbitrária amplia risco de shell injection e uso indevido.

## Decisão

Jobs carregam `operation` e `payload` JSON. O agente só executa operations allowlisted. Shell arbitrário é bloqueado.

## Consequências

- Superfície de ataque menor.
- Novas capabilities exigem mudança de contrato e testes.
- Script signing e sandboxing são requisitos de produção.
