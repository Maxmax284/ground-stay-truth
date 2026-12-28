-- 1. Hide sandbox properties from non-staff guests
DROP POLICY IF EXISTS "Everyone can read active properties" ON public.properties;
CREATE POLICY "Everyone can read active properties"
ON public.properties
FOR SELECT
TO authenticated
USING (
  is_active = true
  AND (
    is_sandbox = false
    OR (select public.has_ops_read((select auth.uid())))
    OR (select public.has_role((select auth.uid()), 'manager'::public.app_role))
  )
);

-- 2. Hide sandbox units from non-staff guests
DROP POLICY IF EXISTS "Authenticated can read active units basic" ON public.units;
CREATE POLICY "Authenticated can read active units basic"
ON public.units
FOR SELECT
TO authenticated
USING (
  is_active = true
  AND (
    NOT public.is_sandbox_property(property_id)
    OR (select public.has_ops_read((select auth.uid())))
    OR (select public.has_role((select auth.uid()), 'manager'::public.app_role))
  )
);

-- 3. Block non-staff guests from creating booking inquiries in sandbox properties or units
DROP POLICY IF EXISTS "Guests can create booking inquiries" ON public.bookings;
CREATE POLICY "Guests can create booking inquiries"
ON public.bookings
FOR INSERT
TO authenticated
WITH CHECK (
  guest_id = (select auth.uid())
  AND state = 'inquiry'::public.booking_state
  AND (property_id IS NULL OR NOT public.is_sandbox_property(property_id))
  AND NOT EXISTS (
    SELECT 1
    FROM public.units u
    JOIN public.properties p ON p.id = u.property_id
    WHERE u.id = unit_id
      AND p.is_sandbox = true
  )
);

-- 4. Exclude sandbox (and inactive) properties from assign_unit_for_group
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
  JOIN public.properties p ON p.id = u.property_id
  WHERE u.group_id = _group_id
    AND u.is_active
    AND p.is_active
    AND p.is_sandbox = false;

  -- Compute how many sibling units are currently free (informational).
  SELECT count(*) INTO _avail
  FROM public.units u
  JOIN public.properties p ON p.id = u.property_id
  WHERE u.group_id = _group_id
    AND u.is_active
    AND p.is_active
    AND p.is_sandbox = false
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
    );

  -- Pick + lock the first free sibling by sort_order.
  SELECT u.id, u.name
  INTO _picked_id, _picked_name
  FROM public.units u
  JOIN public.properties p ON p.id = u.property_id
  WHERE u.group_id = _group_id
    AND u.is_active
    AND p.is_active
    AND p.is_sandbox = false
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