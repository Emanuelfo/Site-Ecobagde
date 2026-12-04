-- Preparação opcional de privilégio mínimo. A role não possui senha nem login.
-- Após executar, crie um login privado no painel e conceda apenas ecobadge_api.
-- Não reutilize essa role em navegadores, Supabase Auth ou clientes não confiáveis.
BEGIN;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ecobadge_api') THEN
    CREATE ROLE ecobadge_api NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
  END IF;
END $$;
GRANT USAGE ON SCHEMA public TO ecobadge_api;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT SELECT, DELETE ON public.usuarios TO ecobadge_api;
GRANT INSERT (nome, email, senha_hash) ON public.usuarios TO ecobadge_api;
GRANT UPDATE (nome, notificacoes, xp, ecopontos) ON public.usuarios TO ecobadge_api;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.rate_limit_windows TO ecobadge_api;
GRANT SELECT, INSERT ON public.leituras, public.quiz_respostas, public.missoes_resgatadas,
  public.cupons_resgatados, public.usuario_conquistas, public.comentarios TO ecobadge_api;
GRANT SELECT, INSERT, DELETE ON public.publicacoes, public.curtidas, public.jwt_revocations TO ecobadge_api;
GRANT USAGE ON SEQUENCE public.usuarios_id_seq, public.leituras_id_seq,
  public.quiz_respostas_id_seq, public.cupons_resgatados_id_seq,
  public.publicacoes_id_seq, public.comentarios_id_seq TO ecobadge_api;

-- A role do servidor precisa operar sobre os dados da aplicação. O isolamento
-- por usuário continua no Express, pois o login próprio não emite auth.uid().
-- As roles anon/authenticated seguem sem políticas/permissões de acesso.
DO $$
DECLARE tabela text;
BEGIN
  FOREACH tabela IN ARRAY ARRAY['usuarios','leituras','quiz_respostas','missoes_resgatadas',
    'cupons_resgatados','usuario_conquistas','publicacoes','curtidas','comentarios',
    'jwt_revocations','rate_limit_windows'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS ecobadge_servidor ON public.%I', tabela);
    EXECUTE format('CREATE POLICY ecobadge_servidor ON public.%I TO ecobadge_api USING (true) WITH CHECK (true)', tabela);
  END LOOP;
END $$;
COMMIT;
