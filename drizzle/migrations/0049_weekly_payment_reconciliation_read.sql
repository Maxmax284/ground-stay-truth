CREATE OR REPLACE FUNCTION public.get_weekly_payment_reconciliation(_week_start date, _property_id uuid DEFAULT NULL)
RETURNS TABLE(
  booking_id uuid,
  property_id uuid,
  state text,
  check_in date,
  check_out date,
  total_price numeric,
  pay_on_arrival boolean,
  unit_name text,
  guest_name text,
  payments jsonb
)
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path TO 'public'
AS $function$
DECLARE
  _uid uuid := auth.uid();
  _is_admin boolean;
  _from timestamptz;
  _to timestamptz;
BEGIN
  IF _uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  _is_admin := public.has_role(_uid, 'admin'::public.app_role);
  IF NOT (_is_admin OR public.has_role(_uid, 'manager'::public.app_role)) THEN
    RAISE EXCEPTION 'management_only' USING ERRCODE = '42501';
  END IF;
  IF _week_start IS NULL THEN
    RAISE EXCEPTION 'week_start_required' USING ERRCODE = '22023';
  END IF;

  _from := (_week_start::timestamp AT TIME ZONE 'Asia/Bangkok');
  _to := ((_week_start + 7)::timestamp AT TIME ZONE 'Asia/Bangkok');

  RETURN QUERY
  SELECT
    b.id,
    b.property_id,
    b.state::text,
    b.check_in,
    b.check_out,
    b.total_price,
    COALESCE(b.pay_on_arrival, false),
    u.name,
    COALESCE(NULLIF(btrim(b.manual_guest_name), ''), pr.full_name),
    COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'amount', p.amount,
        'status', p.status,
        'refund_amount', p.refund_amount,
        'payment_type', p.payment_type,
        'method', p.method,
        'provider', p.provider,
        'has_provider_session', p.provider_session_id IS NOT NULL,
        'created_at', p.created_at
      ) ORDER BY p.created_at)
      FROM public.payments p WHERE p.booking_id = b.id
    ), '[]'::jsonb)
  FROM public.bookings b
  LEFT JOIN public.units u ON u.id = b.unit_id
  LEFT JOIN public.profiles pr ON pr.user_id = b.guest_id
  WHERE (_property_id IS NULL OR b.property_id = _property_id)
    AND (_is_admin OR public.has_property_access(_uid, b.property_id))
    AND (_property_id IS NOT NULL OR NOT public.is_sandbox_property(b.property_id))
    AND (
      (b.check_in < _week_start + 7 AND b.check_out >= _week_start)
      OR EXISTS (
        SELECT 1 FROM public.payments p2
        WHERE p2.booking_id = b.id AND p2.created_at >= _from AND p2.created_at < _to
      )
    )
  ORDER BY b.check_in, b.id;
END $function$;

REVOKE ALL ON FUNCTION public.get_weekly_payment_reconciliation(date, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_weekly_payment_reconciliation(date, uuid) TO authenticated, service_role;