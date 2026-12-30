CREATE TABLE public.session_devices (
  session_id uuid PRIMARY KEY REFERENCES auth.sessions(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  device text NOT NULL CHECK (length(device) BETWEEN 1 AND 60),
  last_seen_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON public.session_devices FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.session_devices TO service_role;
ALTER TABLE public.session_devices ENABLE ROW LEVEL SECURITY;

-- Names the calling session only; the session comes from the signed token, never from the caller.
CREATE FUNCTION public.note_device(p_device text) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path TO '' AS $$
  INSERT INTO public.session_devices(session_id, user_id, device)
  SELECT s.id, s.user_id, left(btrim(p_device), 60) FROM auth.sessions s
  WHERE s.id::text = auth.jwt()->>'session_id' AND s.user_id = auth.uid() AND btrim(p_device) <> ''
  ON CONFLICT (session_id) DO UPDATE SET device = excluded.device, last_seen_at = now()
$$;
REVOKE ALL ON FUNCTION public.note_device(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.note_device(text) TO authenticated;

CREATE FUNCTION public.my_devices() RETURNS TABLE(id uuid, last_used_at timestamptz, device text, is_current boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
  SELECT s.id, greatest(s.created_at, s.updated_at, s.refreshed_at AT TIME ZONE 'UTC', d.last_seen_at), d.device, s.id::text = coalesce(auth.jwt()->>'session_id', '')
  FROM auth.sessions s LEFT JOIN public.session_devices d ON d.session_id = s.id
  WHERE s.user_id = auth.uid() AND (s.not_after IS NULL OR s.not_after > now())
  ORDER BY 4 DESC, 2 DESC LIMIT 50
$$;
REVOKE ALL ON FUNCTION public.my_devices() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_devices() TO authenticated;
REVOKE EXECUTE ON FUNCTION public.my_sessions() FROM authenticated;
COMMENT ON FUNCTION public.my_sessions() IS 'DEPRECATED: replaced by my_devices, because sign-in does not store the browser name';