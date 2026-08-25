-- Tipos de notificação para avisos de prazo de card
ALTER TYPE "NotificationType" ADD VALUE 'CARD_DUE_SOON';
ALTER TYPE "NotificationType" ADD VALUE 'CARD_OVERDUE';

-- Serve à consulta de dedupe diário (findAvisosDePrazoDoDia)
CREATE INDEX "notifications_recipient_id_type_entity_id_created_at_idx"
  ON "notifications" ("recipient_id", "type", "entity_id", "created_at");
