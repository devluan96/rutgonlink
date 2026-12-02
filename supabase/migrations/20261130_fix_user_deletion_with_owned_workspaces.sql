-- Delete users and any workspaces they own in a deterministic order.
-- Keeping both deletes in this function makes the operation atomic.

CREATE OR REPLACE FUNCTION public.delete_users_with_owned_workspaces(
  p_user_ids BIGINT[]
)
RETURNS BIGINT
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_user_ids BIGINT[];
  v_deleted_count BIGINT := 0;
BEGIN
  SELECT COALESCE(array_agg(DISTINCT requested_id), ARRAY[]::BIGINT[])
  INTO v_user_ids
  FROM unnest(COALESCE(p_user_ids, ARRAY[]::BIGINT[])) AS requested(requested_id)
  WHERE requested_id > 0;

  IF cardinality(v_user_ids) = 0 THEN
    RETURN 0;
  END IF;

  DELETE FROM public.workspaces
  WHERE owner_user_id = ANY(v_user_ids);

  DELETE FROM public.users
  WHERE id = ANY(v_user_ids);

  GET DIAGNOSTICS v_deleted_count = ROW_COUNT;
  RETURN v_deleted_count;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.delete_users_with_owned_workspaces(BIGINT[])
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_users_with_owned_workspaces(BIGINT[])
  TO service_role;