-- Aplicar uma vez nos bancos já criados, antes de publicar a API na Vercel.
BEGIN;
CREATE TABLE IF NOT EXISTS public.rate_limit_windows (
  chave       char(64) PRIMARY KEY,
  contagem    integer NOT NULL DEFAULT 1 CHECK (contagem > 0),
  reinicia_em timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS rate_limit_windows_expira_idx
  ON public.rate_limit_windows (reinicia_em);
ALTER TABLE public.rate_limit_windows ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.rate_limit_windows FROM anon, authenticated;
COMMIT;
