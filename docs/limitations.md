# Limitações do MVP e caminho para produção

## Limitações atuais

- `script.run` e `service.status` são simulados somente quando `MOCK_MODE=true`.
- O agente não executa shell arbitrário; em modo real somente `system.info` e `disk.check` são allowlisted.
- Transporte usa HTTPS/long-polling, sem mTLS ou WebSockets.
- Credenciais de dispositivo são opacas e rotacionáveis, mas o estado local do agente fica em arquivo.
- Jobs em execução podem ficar `running` se o agente crashar; não há recovery lease no MVP.
- Alertas são avaliados no heartbeat e na leitura; não há worker dedicado.
- A imutabilidade do banco é aplicada automaticamente na inicialização; a migration também está disponível em `db/audit_immutable.sql`.
- Não há gestão real de patches, assinatura de binários ou sandbox de processos.

## Caminho para produção

1. Implantar PKI e mTLS entre agente e control plane.
2. Usar credenciais de curta duração com rotação automática e secrets manager.
3. Assinar scripts e pacotes, validar assinatura antes da execução e isolar processos em sandbox.
4. Aplicar a trigger de auditoria imutável e backups imutáveis.
5. Adicionar rate limiting distribuído, WebSockets e recovery de jobs com leases.
6. Revisar RBAC, gestão de usuários, isolamento entre tenants e auditoria em testes de penetração.
