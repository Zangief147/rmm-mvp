# ADR 0003: Fila de jobs no PostgreSQL

## Status

Aceito

## Contexto

A fila precisa ser transacional, auditável e simples de operar no MVP.

## Decisão

Armazenar jobs no PostgreSQL e fazer polling com atualização atômica.

## Consequências

- Menos infraestruturas no ambiente local.
- Redis pode ser adicionado para pub/sub e scale futuro.
- Throughput menor que uma fila dedicada.
