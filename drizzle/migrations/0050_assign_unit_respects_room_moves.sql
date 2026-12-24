CREATE OR REPLACE FUNCTION public.assign_unit_for_group(_group_id uuid, _check_in date, _check_out date)
 RETURNS TABLE(unit_id uuid, unit_name text, available_count integer, total_count integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _picked_id uuid;
  _picked_name text;
  _total int;
  _avail int;
BEGIN
  IF _group_id IS NULL OR _check_in IS NULL OR _check_out IS NULL OR _check_out <= _check_in THEN
    RAISE EXCEPTION 'invalid arguments to assign_unit_for_group';
  END IF;

  SELECT count(*) INTO _total
  FROM public.units u
  WHERE u.group_id = _group_id AND u.is_active;

  -- Compute how many sibling units are currently free (informational).
  SELECT count(*) INTO _avail
  FROM public.units u
  WHERE u.group_id = _group_id
    AND u.is_active
    AND NOT EXISTS (
      SELECT 1 FROM public.bookings b
      WHERE b.unit_id = u.id
        AND b.state IN ('inquiry','soft_hold','pending_approval','pending_deposit','confirmed','checked_in')
        AND b.check_in < _check_out
        AND b.check_out > _check_in
    )
    -- Room-by-room segments: a guest moved mid-stay occupies the room they moved into.
    AND NOT EXISTS (
      SELECT 1 FROM public.booking_segments s
      JOIN public.bookings sb ON sb.id = s.booking_id
      WHERE s.unit_id = u.id
        AND s.status IN ('active','pending')
        AND sb.state IN ('inquiry','soft_hold','pending_approval','pending_deposit','confirmed','checked_in')
        AND s.starts_on < _check_out
        AND s.ends_on > _check_in
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.maintenance_blocks m
      WHERE m.unit_id = u.id
        AND m.start_date < _check_out
        AND m.end_date > _check_in
    );

  -- Pick + lock the first free sibling by sort_order.
  SELECT u.id, u.name
  INTO _picked_id, _picked_name
  FROM public.units u
  WHERE u.group_id = _group_id
    AND u.is_active
    AND NOT EXISTS (
      SELECT 1 FROM public.bookings b
      WHERE b.unit_id = u.id
        AND b.state IN ('inquiry','soft_hold','pending_approval','pending_deposit','confirmed','checked_in')
        AND b.check_in < _check_out
        AND b.check_out > _check_in
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.booking_segments s
      JOIN public.bookings sb ON sb.id = s.booking_id
      WHERE s.unit_id = u.id
        AND s.status IN ('active','pending')
        AND sb.state IN ('inquiry','soft_hold','pending_approval','pending_deposit','confirmed','checked_in')
        AND s.starts_on < _check_out
        AND s.ends_on > _check_in
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.maintenance_blocks m
      WHERE m.unit_id = u.id
        AND m.start_date < _check_out
        AND m.end_date > _check_in
    )
  ORDER BY u.sort_order NULLS LAST, u.created_at
  FOR UPDATE OF u SKIP LOCKED
  LIMIT 1;

  RETURN QUERY SELECT _picked_id, _picked_name, _avail, _total;
END;
$function$;