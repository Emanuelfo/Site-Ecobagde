-- Aplicar antes do backend/ frontend desta revisão. Não apaga resgates antigos.
BEGIN;
ALTER TABLE public.cupons_resgatados ADD COLUMN IF NOT EXISTS requisicao_id uuid;
CREATE UNIQUE INDEX IF NOT EXISTS cupons_resgatados_requisicao_uq
  ON public.cupons_resgatados (usuario_id, requisicao_id);

-- Acesso direto pelo navegador não é usado: manter a Data API sem privilégios.
REVOKE ALL ON public.usuarios, public.leituras, public.quiz_respostas,
  public.missoes_resgatadas, public.cupons_resgatados, public.usuario_conquistas,
  public.publicacoes, public.curtidas, public.comentarios, public.jwt_revocations,
  public.rate_limit_windows FROM anon, authenticated;
DO $$
DECLARE tabela text;
BEGIN
  FOREACH tabela IN ARRAY ARRAY['usuarios','leituras','quiz_respostas','missoes_resgatadas',
    'cupons_resgatados','usuario_conquistas','publicacoes','curtidas','comentarios',
    'jwt_revocations','rate_limit_windows'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tabela);
  END LOOP;
END;
$$;
ALTER FUNCTION public.set_atualizado_em() SET search_path = pg_catalog, public;
COMMIT;
