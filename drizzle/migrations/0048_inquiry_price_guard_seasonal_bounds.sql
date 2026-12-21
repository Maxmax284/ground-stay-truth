CREATE OR REPLACE FUNCTION public.inquiry_price_bounds(_unit_id uuid, _check_in date, _check_out date, _num_guests integer)
RETURNS TABLE(price_floor numeric, price_ceiling numeric)
LANGUAGE plpgsql
STABLE
SET search_path TO 'public'
AS $function$
DECLARE
  u record;
  _nights int;
  _hi numeric;
  _lo numeric;
  _rule_hi numeric;
  _rule_lo numeric;
  _guests int;
BEGIN
  SELECT base_price, weekend_price, weekly_rate, monthly_rate, cleaning_fee, extra_bed_fee,
         group_id, min_billable_guests
    INTO u FROM public.units WHERE id = _unit_id;
  IF NOT FOUND OR COALESCE(u.base_price, 0) <= 0 THEN
    RETURN;
  END IF;

  _nights := GREATEST(_check_out - _check_in, 1);
  _hi := GREATEST(u.base_price, COALESCE(u.weekend_price, 0));
  _lo := LEAST(u.base_price,
               COALESCE(NULLIF(u.weekly_rate, 0) / 7, u.base_price),
               COALESCE(NULLIF(u.monthly_rate, 0) / 30, u.base_price));

  -- Seasonal rules for this room or its room type that touch the stay.
  SELECT
    max(CASE WHEN pr.adjustment_type = 'percentage' AND pr.adjustment_value IS NOT NULL
             THEN GREATEST(u.base_price, COALESCE(u.weekend_price, 0)) * (1 + pr.adjustment_value / 100)
             ELSE GREATEST(COALESCE(pr.price, 0), COALESCE(pr.weekend_price, 0)) END),
    min(CASE WHEN pr.adjustment_type = 'percentage' AND pr.adjustment_value IS NOT NULL
             THEN u.base_price * (1 + pr.adjustment_value / 100)
             ELSE NULLIF(LEAST(COALESCE(NULLIF(pr.price, 0), pr.weekend_price),
                               COALESCE(NULLIF(pr.weekend_price, 0), pr.price)), 0) END)
    INTO _rule_hi, _rule_lo
  FROM public.pricing_rules pr
  WHERE (pr.unit_id = _unit_id OR (pr.group_id IS NOT NULL AND pr.group_id = u.group_id))
    AND pr.start_date < _check_out
    AND pr.end_date >= _check_in;

  _hi := GREATEST(_hi, COALESCE(_rule_hi, 0));
  IF _rule_lo IS NOT NULL AND _rule_lo > 0 THEN
    _lo := LEAST(_lo, _rule_lo);
  END IF;

  -- Rooms billed per person never bill fewer than their minimum guests.
  _guests := GREATEST(COALESCE(_num_guests, 1), COALESCE(u.min_billable_guests, 1), 1);

  price_floor := _lo * _nights * 0.5;
  price_ceiling := _hi * _nights * _guests * 2
                   + COALESCE(u.cleaning_fee, 0)
                   + COALESCE(u.extra_bed_fee, 0) * _nights * 2;
  RETURN NEXT;
END $function$;

REVOKE ALL ON FUNCTION public.inquiry_price_bounds(uuid, date, date, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.inquiry_price_bounds(uuid, date, date, integer) TO service_role;

CREATE OR REPLACE FUNCTION public.enforce_guest_inquiry_price()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _floor numeric; _ceil numeric;
BEGIN
  IF auth.uid() IS NULL OR public.has_ops_write(auth.uid()) THEN RETURN NEW; END IF;
  IF NEW.total_price IS NULL THEN RETURN NEW; END IF;
  SELECT b.price_floor, b.price_ceiling INTO _floor, _ceil
    FROM public.inquiry_price_bounds(NEW.unit_id, NEW.check_in, NEW.check_out, NEW.num_guests) b;
  IF NOT FOUND OR _floor IS NULL OR _ceil IS NULL THEN NEW.total_price := NULL; RETURN NEW; END IF;
  IF NEW.total_price < _floor OR NEW.total_price > _ceil THEN
    NEW.total_price := NULL;
  END IF;
  RETURN NEW;
END $function$;