CREATE OR REPLACE FUNCTION public.get_public_reviews(_property_id uuid DEFAULT NULL)
RETURNS TABLE (
  id uuid,
  rating integer,
  title text,
  body text,
  admin_response text,
  admin_response_at timestamptz,
  guest_display_name text,
  stay_check_in date,
  stay_nights integer,
  created_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    r.id,
    r.rating,
    r.title,
    r.body,
    r.admin_response,
    r.admin_response_at,
    CASE
      WHEN NULLIF(btrim(r.guest_display_name), '') IS NULL THEN NULL
      WHEN array_length(regexp_split_to_array(btrim(r.guest_display_name), '\s+'), 1) = 1
        THEN btrim(r.guest_display_name)
      ELSE (regexp_split_to_array(btrim(r.guest_display_name), '\s+'))[1]
        || ' '
        || left((regexp_split_to_array(btrim(r.guest_display_name), '\s+'))[
             array_length(regexp_split_to_array(btrim(r.guest_display_name), '\s+'), 1)
           ], 1)
        || '.'
    END,
    r.stay_check_in,
    r.stay_nights,
    r.created_at
  FROM public.reviews r
  JOIN public.bookings b ON b.id = r.booking_id
  JOIN public.properties p ON p.id = b.property_id
  WHERE r.status = 'approved'
    AND p.is_sandbox = false
    AND (_property_id IS NULL OR b.property_id = _property_id)
  ORDER BY r.created_at DESC, r.id DESC
  LIMIT 6;
$$;

REVOKE ALL ON FUNCTION public.get_public_reviews(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_reviews(uuid) TO anon, authenticated, service_role;