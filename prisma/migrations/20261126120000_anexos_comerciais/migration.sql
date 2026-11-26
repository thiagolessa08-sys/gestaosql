-- CreateEnum
CREATE TYPE "TipoAnexoComercial" AS ENUM ('PROPOSTA', 'CONTRATO');

-- CreateTable
CREATE TABLE "oportunidade_anexos" (
    "id" TEXT NOT NULL,
    "oportunidade_id" TEXT NOT NULL,
    "tipo" "TipoAnexoComercial" NOT NULL,
    "uploaded_by_id" TEXT NOT NULL,
    "filename" TEXT NOT NULL,
    "mime_type" TEXT NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "storage_path" TEXT NOT NULL,
    "uploaded_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "oportunidade_anexos_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "oportunidade_anexos_oportunidade_id_deleted_at_idx" ON "oportunidade_anexos"("oportunidade_id", "deleted_at");

-- AddForeignKey
ALTER TABLE "oportunidade_anexos" ADD CONSTRAINT "oportunidade_anexos_oportunidade_id_fkey" FOREIGN KEY ("oportunidade_id") REFERENCES "oportunidades"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "oportunidade_anexos" ADD CONSTRAINT "oportunidade_anexos_uploaded_by_id_fkey" FOREIGN KEY ("uploaded_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
