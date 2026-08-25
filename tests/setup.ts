// Global test setup

// O transporte SMTP é criado sob demanda em `src/server/email/client.ts`, não
// no import, então nenhum teste precisa de credencial de e-mail no ambiente:
// quem exercita envio mocka o transporte.
