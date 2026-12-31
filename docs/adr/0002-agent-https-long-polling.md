# ADR 0002: HTTPS com long-polling no agente

## Status

Aceito

## Contexto

O MVP precisa de transporte simples, multiplataforma e compativel com proxies.

## Decisão

Usar HTTPS e long-polling em vez de gRPC ou WebSockets no MVP.

## Consequências

- Menos dependencies no agente.
- Latencia de poll maior que WebSocket.
- mTLS e WebSockets ficam para a evolucao de producao.
