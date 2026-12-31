# ADR 0001: Control plane em TypeScript

## Status

Aceito

## Contexto

O MVP precisa mover rápido com testes e contratos tipados.

## Decisão

Usar Node.js 22, Fastify e TypeScript no control plane.

## Consequências

- Desenvolvimento e testes mais rápidos.
- Tipagem compartilhada com o console.
- Go permanece na implementação do agente para binário leve.
