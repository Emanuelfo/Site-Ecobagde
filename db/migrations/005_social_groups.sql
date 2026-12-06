-- Relações sociais e grupos públicos. Aplicar antes de publicar o backend.
BEGIN;
CREATE TABLE IF NOT EXISTS seguidores (
  usuario_id bigint NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  seguido_id bigint NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  PRIMARY KEY (usuario_id, seguido_id), CHECK (usuario_id <> seguido_id)
);
CREATE INDEX IF NOT EXISTS seguidores_destino_idx ON seguidores (seguido_id);
CREATE TABLE IF NOT EXISTS amizades (
  menor_id bigint NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  maior_id bigint NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  solicitante_id bigint NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  aceita boolean NOT NULL DEFAULT false,
  PRIMARY KEY (menor_id, maior_id), CHECK (menor_id < maior_id),
  CHECK (solicitante_id IN (menor_id, maior_id))
);
CREATE INDEX IF NOT EXISTS amizades_maior_idx ON amizades (maior_id);
CREATE TABLE IF NOT EXISTS grupos (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  criador_id bigint NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  nome varchar(80) NOT NULL CHECK (length(nome) BETWEEN 3 AND 80),
  descricao varchar(500) NOT NULL DEFAULT '',
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS grupo_membros (
  grupo_id bigint NOT NULL REFERENCES grupos(id) ON DELETE CASCADE,
  usuario_id bigint NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  PRIMARY KEY (grupo_id, usuario_id)
);
CREATE INDEX IF NOT EXISTS grupo_membros_usuario_idx ON grupo_membros (usuario_id);
ALTER TABLE publicacoes ADD COLUMN IF NOT EXISTS grupo_id bigint REFERENCES grupos(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS publicacoes_grupo_idx ON publicacoes (grupo_id, id DESC);
DO $$ DECLARE tabela text; papel text; BEGIN
  FOREACH tabela IN ARRAY ARRAY['seguidores','amizades','grupos','grupo_membros'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tabela);
    FOREACH papel IN ARRAY ARRAY['anon','authenticated'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = papel) THEN
        EXECUTE format('REVOKE ALL ON public.%I FROM %I', tabela, papel);
      END IF;
    END LOOP;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ecobadge_api') THEN
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO ecobadge_api', tabela);
      EXECUTE format('DROP POLICY IF EXISTS ecobadge_servidor ON public.%I', tabela);
      EXECUTE format('CREATE POLICY ecobadge_servidor ON public.%I TO ecobadge_api USING (true) WITH CHECK (true)', tabela);
    END IF;
  END LOOP;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ecobadge_api') THEN
    GRANT USAGE ON SEQUENCE grupos_id_seq TO ecobadge_api;
  END IF;
END $$;
COMMIT;
