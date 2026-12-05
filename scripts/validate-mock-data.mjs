// Validates the mock JSON datasets against the API conventions (see src/app/core/models/api.dto.ts):
// unique string ids, every id reference resolves, money as integer paise (`...Minor`),
// explicit booleans, ISO 8601 timestamps, images exist.
// Usage: npm run validate:mock-data   (exits 1 on any problem)
import { readFileSync, existsSync } from 'node:fs';

const base = 'src/assets/mock-data/';
const load = (p) => JSON.parse(readFileSync(base + p, 'utf8'));
const articles = load('articles/articles.json');
const categories = load('fabric/fabric-categories.json');
const fabrics = load('fabric/fabrics.json');
const variants = load('fabric/fabric-variants.json');
const images = load('fabric/fabric-images.json');
const premium = load('fabric/premium-fabrics.json');
const bagCharges = load('bag/bag-charges.json');
const tailors = load('tailors/tailors.json');
const master = load('articles/article-stitching-master.json');
const capacity = load('tailors/tailor-capacity.json');
const workload = load('tailors/tailor-workload.json');
const calendar = load('settings/working-calendar.json');
const settings = load('settings/workflow-settings.json');
const autoRules = load('tailors/auto-assign-rules.json');
const pricing = load('tailors/tailor-pricing.json');
const home = load('home/home-data.json');
const login = load('auth/login.json');
const addresses = load('user/addresses.json');
const locationSettings = load('settings/location-settings.json');
const paymentSettings = load('settings/payment-methods.json');

const errors = [];
const ref = (ok, msg) => { if (!ok) errors.push(msg); };
const ids = (list, name) => {
  const map = new Map();
  for (const item of list) {
    if (typeof item.id !== 'string' || !item.id) errors.push(`${name}: record without string id`);
    else if (map.has(item.id)) errors.push(`${name}: duplicate id "${item.id}"`);
    map.set(item.id, item);
  }
  return map;
};
const asset = (url, where) => ref(typeof url === 'string' && existsSync('src/' + url), `${where}: missing file ${url}`);
const money = (v, where) => ref(Number.isInteger(v) && v >= 0, `${where} must be an integer amount in paise >= 0`);
const bool = (v, where) => ref(typeof v === 'boolean', `${where} must be true/false`);
const ISO_TS = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;
const timestamps = (list, name) => {
  for (const r of list) {
    for (const k of ['createdAt', 'updatedAt']) {
      if (r[k] !== undefined) ref(ISO_TS.test(r[k]), `${name} ${r.id}: ${k} must be an ISO 8601 UTC timestamp`);
    }
  }
};
// Money is only allowed in `...Minor` fields (no rupee amounts left behind).
const noMajorMoney = (list, name, keys) => {
  for (const r of list) for (const k of keys) ref(!(k in r), `${name} ${r.id}: use ${k}Minor (paise) instead of ${k}`);
};

const A = ids(articles, 'articles'), C = ids(categories, 'fabric-categories'), F = ids(fabrics, 'fabrics');
const V = ids(variants, 'fabric-variants');
ids(images, 'fabric-images');
const P = ids(premium, 'premium-fabrics');
const T = ids(tailors, 'tailors');

for (const a of articles) {
  asset(a.imageUrl, `article ${a.id}`);
  if (a.banner) asset(a.banner.imageUrl, `article ${a.id} banner`);
  for (const c of a.categoryIds) ref(C.has(c), `article ${a.id}: unknown categoryId "${c}"`);
  noMajorMoney([a], 'article', ['startingPrice']);
}
for (const c of categories) {
  asset(c.imageUrl, `category ${c.id}`);
  bool(c.isVisible, `category ${c.id}: isVisible`);
}
for (const f of fabrics) {
  ref(A.has(f.articleId), `fabric ${f.id}: unknown articleId "${f.articleId}"`);
  ref(C.has(f.categoryId), `fabric ${f.id}: unknown categoryId "${f.categoryId}"`);
  // A fabric can be stitched into articles that offer its category; its own listing article must be one of them.
  ref(!A.has(f.articleId) || A.get(f.articleId).categoryIds.includes(f.categoryId),
    `fabric ${f.id}: category "${f.categoryId}" is not offered by ${f.articleId}`);
  money(f.priceMinor, `fabric ${f.id}: priceMinor`);
  noMajorMoney([f], 'fabric', ['price']);
  bool(f.isTrending, `fabric ${f.id}: isTrending`);
  bool(f.isFeatured, `fabric ${f.id}: isFeatured`);
  const own = variants.filter((v) => v.fabricId === f.id);
  ref(own.length > 0, `fabric ${f.id}: no variant`);
  ref(own.filter((v) => v.isDefault).length === 1, `fabric ${f.id}: needs exactly one default variant`);
}
for (const v of variants) {
  ref(F.has(v.fabricId), `variant ${v.id}: unknown fabricId "${v.fabricId}"`);
  ref(typeof v.colorName === 'string' && v.colorName.trim() !== '', `variant ${v.id}: colorName is required`);
  bool(v.isDefault, `variant ${v.id}: isDefault`);
  ref(images.some((i) => i.variantId === v.id), `variant ${v.id}: no images`);
}
for (const i of images) {
  ref(V.has(i.variantId), `image ${i.id}: unknown variantId "${i.variantId}"`);
  asset(i.url, `image ${i.id}`);
}
for (const p of premium) {
  ref(C.has(p.categoryId), `premium-fabric ${p.id}: unknown categoryId "${p.categoryId}"`);
  ref(!F.has(p.id), `premium-fabric ${p.id}: id clashes with a fabric id`);
  money(p.pricePerMeterMinor, `premium-fabric ${p.id}: pricePerMeterMinor`);
  noMajorMoney([p], 'premium-fabric', ['price', 'pricePerMeter', 'startingPrice']);
  asset(p.imageUrl, `premium-fabric ${p.id}`);
  bool(p.isTrending, `premium-fabric ${p.id}: isTrending`);
  bool(p.isFeatured, `premium-fabric ${p.id}: isFeatured`);
}

ref(typeof bagCharges.currency === 'string' && /^[A-Z]{3}$/.test(bagCharges.currency), 'bag-charges: currency must be an ISO 4217 code');
money(bagCharges.deliveryChargeMinor, 'bag-charges: deliveryChargeMinor');
money(bagCharges.handlingChargeMinor, 'bag-charges: handlingChargeMinor');

// Coordinates: { latitude, longitude } in decimal degrees (null allowed where stated).
const point = (p, where, nullable) => ref((nullable && p === null) || (p && typeof p.latitude === 'number' && typeof p.longitude === 'number' && Math.abs(p.latitude) <= 90 && Math.abs(p.longitude) <= 180), `${where} must be { latitude, longitude }${nullable ? ' or null' : ''}`);

const AVAILABILITY = ['available_today', 'next_day', 'this_week', 'unavailable'];
for (const t of tailors) {
  ref(Number.isInteger(t.experienceYears) && t.experienceYears >= 0, `tailor ${t.id}: experienceYears must be an integer`);
  ref(!('distanceKm' in t), `tailor ${t.id}: do not store distanceKm (it is calculated from the delivery address)`);
  point(t.coordinates, `tailor ${t.id}: coordinates`, true);
  ref(t.serviceRadiusKm === null || (typeof t.serviceRadiusKm === 'number' && t.serviceRadiusKm > 0), `tailor ${t.id}: serviceRadiusKm must be a number > 0 or null`);
  ref(AVAILABILITY.includes(t.availability?.status), `tailor ${t.id}: availability.status must be one of ${AVAILABILITY.join(', ')}`);
  ref(t.availability?.nextAvailableAt === null || ISO_TS.test(t.availability?.nextAvailableAt ?? ''), `tailor ${t.id}: availability.nextAvailableAt must be null or ISO 8601`);
  ref(/^\+[1-9]\d{7,14}$/.test(t.contactNumber ?? ''), `tailor ${t.id}: contactNumber must be E.164, e.g. +919000010001`);
  noMajorMoney([t], 'tailor', ['startingPrice']);
  asset(t.imageUrl, `tailor ${t.id}`);
}
// Stitching master: one active standard per article (price fallback + stitching hours).
const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const date = (v, where) => ref(ISO_DATE.test(v ?? '') && new Date(`${v}T00:00:00Z`).toISOString().startsWith(v), `${where} must be a valid yyyy-MM-dd date`);
const positive = (v, where) => ref(typeof v === 'number' && Number.isFinite(v) && v > 0, `${where} must be a number > 0`);
const count = (v, where) => ref(Number.isInteger(v) && v >= 0, `${where} must be an integer >= 0`);
const weekdays = (v, where) =>
  ref(Array.isArray(v) && v.length > 0 && v.every((d) => WEEKDAYS.includes(d)) && new Set(v).size === v.length,
    `${where} must be a non-empty list of distinct weekdays (${WEEKDAYS.join(', ')})`);
const oneEach = (list, key, name) => {
  const seen = new Set();
  for (const r of list) { ref(!seen.has(r[key]), `${name}: more than one record for ${r[key]}`); seen.add(r[key]); }
};

ids(master, 'article-stitching-master');
const activeStandard = new Set();
for (const m of master) {
  ref(A.has(m.articleId), `article-stitching-master ${m.id}: unknown articleId ${m.articleId}`);
  money(m.standardStitchingPriceMinor, `article-stitching-master ${m.id}: standardStitchingPriceMinor`);
  noMajorMoney([m], 'article-stitching-master', ['standardStitchingPrice']);
  ref(m.currency === bagCharges.currency, `article-stitching-master ${m.id}: currency ${m.currency} differs from bag-charges ${bagCharges.currency}`);
  positive(m.standardStitchingHours, `article-stitching-master ${m.id}: standardStitchingHours`);
  bool(m.isActive, `article-stitching-master ${m.id}: isActive`);
  if (!m.isActive) continue;
  ref(!activeStandard.has(m.articleId), `article-stitching-master: more than one active standard for ${m.articleId}`);
  activeStandard.add(m.articleId);
}
for (const a of articles) ref(activeStandard.has(a.id), `article-stitching-master: no active standard for ${a.id} (needed for delivery dates)`);

// Tailor capacity and workload: one record per tailor.
ids(capacity, 'tailor-capacity');
oneEach(capacity, 'tailorId', 'tailor-capacity');
for (const c of capacity) {
  ref(T.has(c.tailorId), `tailor-capacity ${c.id}: unknown tailorId ${c.tailorId}`);
  ref(typeof c.dailyCapacityHours === 'number' && c.dailyCapacityHours > 0 && c.dailyCapacityHours <= 24 * 4,
    `tailor-capacity ${c.id}: dailyCapacityHours must be > 0 (staff-hours per day)`);
  weekdays(c.workingDays, `tailor-capacity ${c.id}: workingDays`);
  bool(c.isAcceptingOrders, `tailor-capacity ${c.id}: isAcceptingOrders`);
}
for (const t of tailors) ref(capacity.some((c) => c.tailorId === t.id), `tailor-capacity: no record for ${t.id} (no delivery date possible)`);
ids(workload, 'tailor-workload');
oneEach(workload, 'tailorId', 'tailor-workload');
for (const w of workload) {
  ref(T.has(w.tailorId), `tailor-workload ${w.id}: unknown tailorId ${w.tailorId}`);
  ref(typeof w.pendingHours === 'number' && w.pendingHours >= 0, `tailor-workload ${w.id}: pendingHours must be a number >= 0`);
  ref(ISO_TS.test(w.updatedAt ?? ''), `tailor-workload ${w.id}: updatedAt must be an ISO 8601 UTC timestamp`);
}

// Working calendar and workflow settings.
weekdays(calendar.businessWorkingDays, 'working-calendar: businessWorkingDays');
ids(calendar.holidays ?? [], 'working-calendar holidays');
oneEach(calendar.holidays ?? [], 'date', 'working-calendar holidays');
for (const h of calendar.holidays ?? []) date(h.date, `working-calendar holiday ${h.id}: date`);
ids(calendar.tailorLeaves ?? [], 'working-calendar tailorLeaves');
for (const l of calendar.tailorLeaves ?? []) {
  ref(T.has(l.tailorId), `working-calendar leave ${l.id}: unknown tailorId ${l.tailorId}`);
  date(l.startDate, `working-calendar leave ${l.id}: startDate`);
  date(l.endDate, `working-calendar leave ${l.id}: endDate`);
  ref(l.startDate <= l.endDate, `working-calendar leave ${l.id}: startDate is after endDate`);
}
count(settings.trialWorkingDays, 'workflow-settings: trialWorkingDays');
count(settings.deliveryBufferWorkingDays, 'workflow-settings: deliveryBufferWorkingDays');
bool(settings.startOnBookingDay, 'workflow-settings: startOnBookingDay');
ref(Number.isInteger(settings.maxSchedulingDays) && settings.maxSchedulingDays > 0, 'workflow-settings: maxSchedulingDays must be an integer > 0');
ref(T.has(autoRules.defaultTailorId), `auto-assign-rules: unknown defaultTailorId ${autoRules.defaultTailorId}`);
for (const rule of autoRules.rules ?? []) {
  ref(A.has(rule.articleId), `auto-assign-rules: unknown articleId ${rule.articleId}`);
  ref(T.has(rule.tailorId), `auto-assign-rules: unknown tailorId ${rule.tailorId}`);
}

// Stitching prices: one active record per tailor + article, integer paise.
ids(pricing, 'tailor-pricing');
const activePrice = new Map();
for (const p of pricing) {
  ref(T.has(p.tailorId), `tailor-pricing ${p.id}: unknown tailorId ${p.tailorId}`);
  ref(A.has(p.articleId), `tailor-pricing ${p.id}: unknown articleId ${p.articleId}`);
  money(p.stitchingPriceMinor, `tailor-pricing ${p.id}: stitchingPriceMinor`);
  noMajorMoney([p], 'tailor-pricing', ['stitchingPrice']);
  ref(p.currency === bagCharges.currency, `tailor-pricing ${p.id}: currency ${p.currency} differs from bag-charges ${bagCharges.currency}`);
  bool(p.isActive, `tailor-pricing ${p.id}: isActive`);
  if (!p.isActive) continue;
  const key = `${p.tailorId}|${p.articleId}`;
  ref(!activePrice.has(key), `tailor-pricing: more than one active price for ${p.tailorId} + ${p.articleId}`);
  activePrice.set(key, p.stitchingPriceMinor);
}
for (const rule of autoRules.rules ?? []) {
  ref(activePrice.has(`${rule.tailorId}|${rule.articleId}`), `auto-assign-rules: ${rule.tailorId} has no active price for ${rule.articleId}`);
}

// Home feed: references only, and every id resolves.
for (const id of home.topRatedFabricIds ?? []) ref(P.has(id), `home-data: unknown topRatedFabricId ${id}`);
for (const id of home.topRatedTailorIds ?? []) ref(T.has(id), `home-data: unknown topRatedTailorId ${id}`);
ref(!('topRatedFabrics' in home) && !('topRatedTailors' in home), 'home-data: reference fabrics/tailors by id, do not copy them');
for (const b of home.banners ?? []) asset(b.imageUrl, `home banner ${b.id}`);

ref(ISO_TS.test(login.mockUser?.createdAt ?? ''), 'auth/login: mockUser.createdAt must be an ISO 8601 UTC timestamp');

// Saved addresses: owned by a known user, complete, Indian PIN code and E.164 phone.
ids(addresses, 'addresses');
const LABELS = ['home', 'work', 'other'];
for (const a of addresses) {
  ref(a.userId === login.mockUser?.id, `address ${a.id}: unknown userId ${a.userId}`);
  ref(LABELS.includes(a.label), `address ${a.id}: label must be one of ${LABELS.join(', ')}`);
  for (const k of ['recipientName', 'line1', 'line2', 'city', 'state']) ref(typeof a[k] === 'string' && a[k].trim() !== '', `address ${a.id}: ${k} is required`);
  ref(typeof a.landmark === 'string', `address ${a.id}: landmark must be a string`);
  ref(/^[1-9]\d{5}$/.test(a.postalCode ?? ''), `address ${a.id}: postalCode must be a 6-digit PIN code`);
  ref(/^\+91[6-9]\d{9}$/.test(a.phoneNumber ?? ''), `address ${a.id}: phoneNumber must be E.164, e.g. +919999999999`);
  ref(/^[A-Z]{2}$/.test(a.countryCode ?? ''), `address ${a.id}: countryCode must be ISO 3166-1 alpha-2`);
  point(a.coordinates, `address ${a.id}: coordinates`, true);
  ref(a.coordinatesAccuracyM === null || (typeof a.coordinatesAccuracyM === 'number' && a.coordinatesAccuracyM >= 0), `address ${a.id}: coordinatesAccuracyM must be a number >= 0 or null`);
  ref(['manual', 'current_location'].includes(a.source), `address ${a.id}: source must be manual or current_location`);
  bool(a.isDefault, `address ${a.id}: isDefault`);
}
ref(addresses.filter((a) => a.isDefault).length <= 1, 'addresses: more than one default address');

// Location and payment settings.
bool(locationSettings.autoDetectWhenNoAddress, 'location-settings: autoDetectWhenNoAddress');
bool(locationSettings.geolocation?.enableHighAccuracy, 'location-settings: geolocation.enableHighAccuracy');
positive(locationSettings.geolocation?.timeoutMs, 'location-settings: geolocation.timeoutMs');
count(locationSettings.geolocation?.maximumAgeMs, 'location-settings: geolocation.maximumAgeMs');
ref(['none', 'nominatim'].includes(locationSettings.reverseGeocoding?.provider), 'location-settings: reverseGeocoding.provider must be none or nominatim');
ref(locationSettings.reverseGeocoding?.provider === 'none' || /^https:\/\//.test(locationSettings.reverseGeocoding?.endpoint ?? ''), 'location-settings: reverseGeocoding.endpoint must be an https URL');
ref(/^[A-Z]{2}$/.test(locationSettings.defaultCountryCode ?? ''), 'location-settings: defaultCountryCode must be ISO 3166-1 alpha-2');
const PAYMENT_METHODS = ['online', 'cod'];
ids(paymentSettings.methods ?? [], 'payment-methods');
for (const m of paymentSettings.methods ?? []) {
  ref(PAYMENT_METHODS.includes(m.id), `payment-methods: unknown method ${m.id}`);
  ref(typeof m.label === 'string' && m.label !== '' && typeof m.description === 'string', `payment-methods ${m.id}: label and description are required`);
  bool(m.isEnabled, `payment-methods ${m.id}: isEnabled`);
}
ref((paymentSettings.methods ?? []).some((m) => m.isEnabled), 'payment-methods: no enabled payment method');
ref(paymentSettings.gateway && (paymentSettings.gateway.provider === null || typeof paymentSettings.gateway.provider === 'string'), 'payment-methods: gateway.provider must be a string or null');

timestamps(articles, 'article');
timestamps(categories, 'category');
timestamps(fabrics, 'fabric');
timestamps(variants, 'variant');
timestamps(images, 'image');
timestamps(premium, 'premium-fabric');
timestamps(tailors, 'tailor');
timestamps(pricing, 'tailor-pricing');
timestamps(master, 'article-stitching-master');
timestamps(capacity, 'tailor-capacity');
timestamps(addresses, 'address');

if (errors.length) {
  console.error(`Mock data: ${errors.length} problem(s)\n - ` + errors.join('\n - '));
  process.exit(1);
}
console.log(`Mock data OK: ${articles.length} articles, ${categories.length} categories, ${fabrics.length} fabrics, ${variants.length} variants, ${images.length} images, ${premium.length} premium fabrics, ${tailors.length} tailors, ${(autoRules.rules ?? []).length} auto-assign rules, ${pricing.length} tailor prices, ${master.length} stitching standards, ${capacity.length} tailor capacities, ${workload.length} workloads, ${(calendar.holidays ?? []).length} holidays, ${(calendar.tailorLeaves ?? []).length} tailor leaves, ${addresses.length} saved addresses, ${(paymentSettings.methods ?? []).length} payment methods`);
