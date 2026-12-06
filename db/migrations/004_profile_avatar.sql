-- Execute antes de publicar a versão com fotos de perfil. Reaplicável.
BEGIN;
ALTER TABLE public.usuarios ADD COLUMN IF NOT EXISTS avatar_url varchar(2048);
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ecobadge_api') THEN
    GRANT UPDATE (avatar_url) ON public.usuarios TO ecobadge_api;
  END IF;
END $$;
COMMIT;
