/**
 * Pricing calculator — the deterministic waterfall that turns a booking
 * request into a total.
 *
 * BUSINESS-CRITICAL. Same input must always produce the same output.
 * If you change the order of operations here, prices drift and staff lose trust.
 *
 * Order of operations (do not shuffle):
 *   1. Base rate per unit per night (weekday/weekend split)
 *   2. Pricing rules overlay (seasonal, promo, per-property overrides) —
 *      these outrank weekly/monthly flat rates, which only fill uncovered nights
 *   3. Extra beds / extra guests
 *   4. Long-stay discount tiers (7 / 14 / 30 nights)
 *   5. Loyalty discount (repeat guest)
 *   6. VAT applied per `tax_included` policy
 *
 * Reads: `units`, `pricing_rules`, `policy_settings`.
 * Pure function — no I/O. All lookups are passed in.
 */
import { eachDayOfInterval, parseISO, isWeekend, format, differenceInCalendarDays } from "date-fns";
import type { Tables } from "@/integrations/supabase/types";
import type { PolicySetting } from "@/hooks/usePolicySettings";

type Unit = Tables<"units">;
type PricingRule = Tables<"pricing_rules">;

export interface NightBreakdown {
  date: string;
  price: number;
  source: "override" | "seasonal" | "weekend" | "base";
  ruleName?: string;
}

export interface LongStayDiscount {
  tierLabel: string;
  percentage: number;
  amount: number;
}

export interface LoyaltyDiscount {
  tierLabel: string;
  percentage: number;
  amount: number;
}

export interface PricingSummary {
  nights: NightBreakdown[];
  subtotal: number;
  cleaningFee: number;
  extraBedTotal: number;
  longStayDiscount: LongStayDiscount | null;
  loyaltyDiscount: LoyaltyDiscount | null;
  total: number;
  billableGuests?: number;
  actualGuests?: number;
  minBillableGuests?: number;
}


/**
 * Get the best applicable long-stay discount tier.
 */
export function getLongStayDiscount(
  nightCount: number,
  subtotal: number,
  policies?: PolicySetting[] | null
): LongStayDiscount | null {
  if (!policies || nightCount < 7) return null;

  const get = (key: string) => {
    const p = policies.find((p) => p.key === key);
    return p ? Number(p.value) : 0;
  };

  const tiers = [
    { min: 30, pct: get("long_stay_30_nights_discount_percentage"), label: "30+ nights" },
    { min: 14, pct: get("long_stay_14_nights_discount_percentage"), label: "14+ nights" },
    { min: 7, pct: get("long_stay_7_nights_discount_percentage"), label: "7+ nights" },
  ];

  for (const tier of tiers) {
    if (nightCount >= tier.min && tier.pct > 0) {
      return {
        tierLabel: tier.label,
        percentage: tier.pct,
        amount: Math.round((subtotal * tier.pct) / 100 * 100) / 100,
      };
    }
  }

  return null;
}

/**
 * Get loyalty discount based on completed stays.
 * Only activates when loyalty_pricing_enabled is true and percentages > 0.
 */
export function getLoyaltyDiscount(
  completedStays: number,
  subtotal: number,
  policies?: PolicySetting[] | null
): LoyaltyDiscount | null {
  if (!policies || completedStays < 1) return null;

  const get = (key: string) => {
    const p = policies.find((p) => p.key === key);
    return p ? String(p.value) : "";
  };

  const enabled = get("loyalty_pricing_enabled") === "true";
  if (!enabled) return null;

  const pct3 = Number(get("loyalty_3rd_stay_discount_percentage")) || 0;
  const pct2 = Number(get("loyalty_2nd_stay_discount_percentage")) || 0;

  let pct = 0;
  let label = "";
  if (completedStays >= 2 && pct3 > 0) {
    pct = pct3;
    label = "3rd+ stay";
  } else if (completedStays >= 1 && pct2 > 0) {
    pct = pct2;
    label = "2nd stay";
  }

  if (pct <= 0) return null;

  return {
    tierLabel: label,
    percentage: pct,
    amount: Math.round((subtotal * pct) / 100 * 100) / 100,
  };
}

/**

 * Resolve which seasonal rules apply to a given unit.
 *
 * Two scopes exist:
 *  - `unit_id` set  → rule applies to that one room only (manual override)
 *  - `group_id` set → rule applies to every room of that type
 *
 * Unit-level rules are returned first so `.find()` picks them over a group
 * rule covering the same night.
 */
export function getRulesForUnit(
  pricingRules: PricingRule[],
  unit: Pick<Unit, "id"> & { group_id?: string | null | undefined }
): PricingRule[] {
  const byDate = (a: PricingRule, b: PricingRule) => a.start_date.localeCompare(b.start_date);
  const unitLevel = pricingRules.filter((r) => r.unit_id === unit.id).sort(byDate);
  const groupLevel = unit.group_id
    ? pricingRules.filter((r) => !r.unit_id && (r as any).group_id === unit.group_id).sort(byDate)
    : [];
  return [...unitLevel, ...groupLevel];
}


/**
 * Calculate nightly prices using the constitutional cascade:
 * 1. Manual override (highest priority)
 * 2. Seasonal pricing rules
 * 3. Weekend pricing
 * 4. Base price
 *
 * Then apply long-stay and/or loyalty discounts.
 */
export function calculatePricing(
  unit: Unit,
  checkIn: string,
  checkOut: string,
  pricingRules: PricingRule[],
  priceOverride?: number | null,
  policies?: PolicySetting[] | null,
  completedStays?: number,
  extraBeds?: number,
  numGuests?: number,
  /** Nights used to pick the long-stay tier (e.g. full leg length when pricing only added nights). */
  tierNights?: number
): PricingSummary {
  if (!checkIn || !checkOut) {
    return { nights: [], subtotal: 0, cleaningFee: 0, extraBedTotal: 0, longStayDiscount: null, loyaltyDiscount: null, total: 0 };
  }

  const startDate = parseISO(checkIn);
  const endDate = parseISO(checkOut);

  if (endDate <= startDate) {
    return { nights: [], subtotal: 0, cleaningFee: 0, extraBedTotal: 0, longStayDiscount: null, loyaltyDiscount: null, total: 0 };
  }

  const nightDates = eachDayOfInterval({ start: startDate, end: new Date(endDate.getTime() - 86400000) });
  const nightCount = nightDates.length;

  // Occupancy pricing:
  //   billableGuests = max(numGuests, unit.min_billable_guests ?? 1)
  // per_person multiplier now uses billableGuests (not capacity), so a
  // Twin room with min_billable_guests=2 always bills for at least 2,
  // whether the guest selects 1 or 2 people.
  const pricingType = (unit as any).pricing_type as string | undefined;
  const isPerPerson = pricingType === "per_person";
  const minBillable = Math.max(1, Number((unit as any).min_billable_guests ?? 0) || 1);
  const actualGuests = Math.max(1, Number(numGuests ?? 0) || 1);
  const billableGuests = Math.max(actualGuests, minBillable);
  const guestMultiplier = isPerPerson ? billableGuests : 1;


  // Check if weekly or monthly flat rate applies
  const weeklyRate = unit.weekly_rate != null ? Number(unit.weekly_rate) : null;
  const monthlyRate = unit.monthly_rate != null ? Number(unit.monthly_rate) : null;

  let useFixedRate = false;
  let fixedRatePerNight = 0;
  let fixedRateSource: "monthly_rate" | "weekly_rate" | null = null;

  if (monthlyRate && monthlyRate > 0 && nightCount >= 28) {
    fixedRatePerNight = Math.round((monthlyRate / 30) * 100) / 100;
    useFixedRate = true;
    fixedRateSource = "monthly_rate";
  } else if (weeklyRate && weeklyRate > 0 && nightCount >= 7) {
    fixedRatePerNight = Math.round((weeklyRate / 7) * 100) / 100;
    useFixedRate = true;
    fixedRateSource = "weekly_rate";
  }

  // Scope resolution: a rule can target one specific unit (override) or a
  // whole room type via `group_id`. Unit-level rules win when both cover the
  // same night — that's how Superior Single 5 keeps its manual price.
  const unitRules = getRulesForUnit(pricingRules, unit);


  const nights: NightBreakdown[] = nightDates.map((date) => {
    const dateStr = format(date, "yyyy-MM-dd");

    if (priceOverride != null && priceOverride > 0) {
      return { date: dateStr, price: priceOverride, source: "override" as const };
    }

    // Seasonal rules outrank weekly/monthly flat rates. A high/peak season
    // price is a deliberate decision; a long-stay flat rate must never quietly
    // undercut it (that's how Superior Twin 8 was quoting base rate on a
    // 15-night high-season stay).
    const matchingRule = unitRules.find(
      (r) => dateStr >= r.start_date && dateStr <= r.end_date
    );
    if (matchingRule) {
      let seasonalPrice: number;
      const isPercentage = matchingRule.adjustment_type === "percentage" && matchingRule.adjustment_value != null;

      if (isPercentage) {
        const baseForCalc = isWeekend(date) && unit.weekend_price != null && Number(unit.weekend_price) > 0
          ? Number(unit.weekend_price)
          : Number(unit.base_price);
        seasonalPrice = Math.round(baseForCalc * (1 + Number(matchingRule.adjustment_value) / 100) * 100) / 100;
      } else if (isWeekend(date) && matchingRule.weekend_price != null && Number(matchingRule.weekend_price) > 0) {
        seasonalPrice = Number(matchingRule.weekend_price);
      } else {
        seasonalPrice = Number(matchingRule.price);
      }

      return {
        date: dateStr,
        price: seasonalPrice,
        source: "seasonal" as const,
        ruleName: matchingRule.name,
      };
    }

    // Weekly/monthly flat rate applies only to nights no seasonal rule covers.
    if (useFixedRate) {
      return { date: dateStr, price: fixedRatePerNight, source: "base" as const, ruleName: fixedRateSource === "monthly_rate" ? "Monthly Rate" : "Weekly Rate" };
    }


    if (isWeekend(date) && unit.weekend_price != null && Number(unit.weekend_price) > 0) {
      return { date: dateStr, price: Number(unit.weekend_price), source: "weekend" as const };
    }

    return { date: dateStr, price: Number(unit.base_price), source: "base" as const };
  });

  // Apply per-person multiplier to each night
  if (isPerPerson) {
    nights.forEach((n) => { n.price = Math.round(n.price * guestMultiplier * 100) / 100; });
  }

  const subtotal = nights.reduce((sum, n) => sum + n.price, 0);
  const cleaningFee = Number(unit.cleaning_fee ?? 0);

  // Long-stay discount — skipped only when every night is already on a
  // weekly/monthly flat rate (otherwise seasonal nights would lose the tier).
  const allNightsFixed = useFixedRate && nights.every((n) => n.ruleName === "Weekly Rate" || n.ruleName === "Monthly Rate");
  const longStayDiscount = allNightsFixed ? null : getLongStayDiscount(Math.max(nights.length, tierNights ?? 0), subtotal, policies);

  // Loyalty discount
  const loyaltyDiscount = getLoyaltyDiscount(completedStays ?? 0, subtotal, policies);

  // Resolve stacking
  let discountAmount = 0;
  let appliedLongStay = longStayDiscount;
  let appliedLoyalty = loyaltyDiscount;

  if (longStayDiscount && loyaltyDiscount) {
    const stacksStr = policies?.find((p) => p.key === "loyalty_discount_stacks_with_long_stay");
    const stacks = stacksStr ? String(stacksStr.value) === "true" : false;

    if (stacks) {
      const loyaltyAmt = loyaltyDiscount.amount;
      const remainder = subtotal - loyaltyAmt;
      const longStayAmt = Math.round((remainder * longStayDiscount.percentage) / 100 * 100) / 100;
      appliedLongStay = { ...longStayDiscount, amount: longStayAmt };
      discountAmount = loyaltyAmt + longStayAmt;
    } else {
      if (longStayDiscount.amount >= loyaltyDiscount.amount) {
        appliedLoyalty = null;
        discountAmount = longStayDiscount.amount;
      } else {
        appliedLongStay = null;
        discountAmount = loyaltyDiscount.amount;
      }
    }
  } else {
    discountAmount = (longStayDiscount?.amount ?? 0) + (loyaltyDiscount?.amount ?? 0);
  }

  // Extra bed surcharge
  const bedCount = Math.min(extraBeds ?? 0, (unit as any).max_extra_beds ?? 0);
  const extraBedFee = Number((unit as any).extra_bed_fee) || 0;
  const extraBedTotal = bedCount * extraBedFee * nights.length;

  return {
    nights,
    subtotal,
    cleaningFee,
    extraBedTotal,
    longStayDiscount: appliedLongStay,
    loyaltyDiscount: appliedLoyalty,
    total: subtotal - discountAmount + cleaningFee + extraBedTotal,
    billableGuests,
    actualGuests,
    minBillableGuests: minBillable,
  };
}

