// Validates the mock JSON datasets against the API conventions (see src/app/core/api/api.dto.ts):
// unique string ids, every id reference resolves, money as integer paise (`...Minor`),
// explicit booleans, ISO 8601 timestamps, images exist.
// Usage: npm run validate:mock-data   (exits 1 on any problem; runs once for the app data and once with --test-fixtures)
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
const orderStatuses = load('settings/order-statuses.json');
const orders = load('orders/orders.json');
const measurementTemplates = load('measurements/measurement-templates.json');
const appPreferences = load('settings/app-preferences.json');
const helpCenter = load('support/help-center.json');
const legalDocuments = load('legal/legal-documents.json');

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


// Saved addresses: owned by a known user, complete, Indian PIN code and E.164 phone.
ids(addresses, 'addresses');
const LABELS = ['home', 'work', 'other'];
for (const a of addresses) {
  ref((login.accounts ?? []).some((acc) => acc.user.id === a.userId), `address ${a.id}: unknown userId ${a.userId}`);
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

// Order statuses: every status, category and payment status exactly once.
const ORDER_STATUSES = ['payment_pending', 'confirmed', 'processing', 'stitching', 'stitched', 'trial', 'alteration', 'trial_completed', 'ready', 'out_for_delivery', 'delivered', 'completed', 'cancelled'];
const ORDER_CATEGORIES = ['active', 'history', 'cancelled'];
const PAYMENT_STATUSES = ['cod_due', 'awaiting_payment', 'paid', 'failed', 'not_due', 'refund_pending', 'refunded'];
const TONES = ['info', 'progress', 'warning', 'success', 'danger'];
const exactly = (list, expected, name) => {
  const got = (list ?? []).map((x) => x.id);
  ref(got.length === expected.length && expected.every((id) => got.includes(id)), name + ' must list exactly: ' + expected.join(', '));
  ids(list ?? [], name);
};
exactly(orderStatuses.statuses, ORDER_STATUSES, 'order-statuses.statuses');
exactly(orderStatuses.categories, ORDER_CATEGORIES, 'order-statuses.categories');
exactly(orderStatuses.paymentStatuses, PAYMENT_STATUSES, 'order-statuses.paymentStatuses');
const steps = new Set();
for (const st of orderStatuses.statuses ?? []) {
  const w = 'order-statuses ' + st.id;
  ref(typeof st.label === 'string' && st.label !== '' && typeof st.description === 'string', w + ': label and description are required');
  ref(ORDER_CATEGORIES.includes(st.category), w + ': unknown category ' + st.category);
  ref(TONES.includes(st.tone), w + ': unknown tone ' + st.tone);
  ref(st.step === null || (Number.isInteger(st.step) && !steps.has(st.step)), w + ': step must be a unique integer or null');
  if (st.step !== null) steps.add(st.step);
  ref((st.step === null) === (st.category === 'cancelled'), w + ': only cancelled statuses are off the timeline');
  bool(st.optional, w + ': optional');
  bool(st.customerCancellable, w + ': customerCancellable');
}
for (const c of orderStatuses.categories ?? []) {
  ref([c.label, c.emptyTitle, c.emptyMessage].every((v) => typeof v === 'string' && v !== ''), 'order-statuses category ' + c.id + ': label, emptyTitle and emptyMessage are required');
}
for (const p of orderStatuses.paymentStatuses ?? []) {
  ref(typeof p.label === 'string' && p.label !== '' && TONES.includes(p.tone), 'order-statuses payment ' + p.id + ': label and a known tone are required');
}

// Orders (server copies): same shape the app saves at checkout.
ref(Array.isArray(orders), 'orders/orders.json must be an array');
ids(orders, 'orders');
for (const o of orders) {
  const w = 'order ' + o.id;
  ref(typeof o.orderNumber === 'string' && typeof o.userId === 'string', w + ': orderNumber and userId are required');
  ref(ORDER_STATUSES.includes(o.status), w + ': unknown status ' + o.status);
  ref(Array.isArray(o.statusHistory) && o.statusHistory.length > 0 && o.statusHistory.at(-1).status === o.status, w + ': statusHistory must end with the current status');
  for (const e of o.statusHistory ?? []) ref(ORDER_STATUSES.includes(e.status) && ISO_TS.test(e.at ?? ''), w + ': bad status event');
  ref(ISO_TS.test(o.createdAt ?? '') && ISO_TS.test(o.updatedAt ?? ''), w + ': createdAt/updatedAt must be ISO timestamps');
  ref(Array.isArray(o.items) && o.items.length > 0 && Array.isArray(o.tailors), w + ': items and tailors are required');
  ref(o.payment && PAYMENT_STATUSES.includes(o.payment.status) && PAYMENT_METHODS.includes(o.payment.method), w + ': bad payment');
  ref(o.billing && typeof o.billing.grandTotal === 'number', w + ': billing is required');
}

// ------------------------------------------------------------ Menu (My Account)
const nonEmpty = (v, where) => ref(typeof v === 'string' && v.trim().length > 0, `${where} must be a non-empty string`);
ref(Array.isArray(measurementTemplates), 'measurement-templates must be an array');
// Versioned: one record per (article, version); older versions are "retired" and kept for old order records.
const templateIds = new Set();
const activeTemplate = new Map();
for (const t of measurementTemplates) {
  const w = `measurement-templates ${t.templateId ?? t.articleId}`;
  ref(A.has(t.articleId), w + ': unknown articleId');
  ref(Number.isInteger(t.version) && t.version >= 1, w + ': version must be a positive integer');
  ref(t.templateId === `${t.articleId.replace(/^art_/, '')}-v${t.version}`, w + ': templateId must be "<article>-v<version>"');
  ref(!templateIds.has(t.templateId), w + ': duplicate templateId');
  templateIds.add(t.templateId);
  ref(t.status === 'active' || t.status === 'retired', w + ': status must be active or retired');
  if (t.status === 'active') {
    ref(!activeTemplate.has(t.articleId), w + ': only one active version per article');
    activeTemplate.set(t.articleId, t);
  }
  nonEmpty(t.articleName, w + '.articleName');
  ref(Array.isArray(t.fields) && t.fields.some((f) => f.required && f.type !== 'choice'), w + ': needs at least one required number field');
  const fieldIds = new Set();
  for (const fd of t.fields ?? []) {
    ref(typeof fd.id === 'string' && /^[a-z][A-Za-z]*$/.test(fd.id) && !fieldIds.has(fd.id), `${w}: bad or duplicate field id "${fd.id}"`);
    fieldIds.add(fd.id);
    nonEmpty(fd.label, `${w}.${fd.id}.label`);
    nonEmpty(fd.group, `${w}.${fd.id}.group`);
    bool(fd.required, `${w}.${fd.id}.required`);
    if (fd.type === 'choice') {
      ref(Array.isArray(fd.options) && fd.options.length >= 2 && fd.options.every((o) => typeof o === 'string' && o), `${w}.${fd.id}: a choice needs 2+ options`);
    } else {
      ref(fd.type === undefined || fd.type === 'number', `${w}.${fd.id}: type must be number or choice`);
      ref(typeof fd.minIn === 'number' && typeof fd.maxIn === 'number' && fd.minIn > 0 && fd.minIn < fd.maxIn, `${w}.${fd.id}: need 0 < minIn < maxIn`);
      if (fd.placeholder !== undefined) ref(Number(fd.placeholder) >= fd.minIn && Number(fd.placeholder) <= fd.maxIn, `${w}.${fd.id}: placeholder must be in range`);
    }
  }
}
for (const id of A.keys()) ref(activeTemplate.has(id), `measurement-templates: no active template for article ${id}`);
const templateById = new Map(measurementTemplates.map((t) => [t.templateId, t]));

const NOTIFICATION_CATEGORIES = ['order', 'tailor', 'measurement', 'trial', 'delivery'];
exactly(appPreferences.notificationCategories ?? [], NOTIFICATION_CATEGORIES, 'app-preferences.notificationCategories');
for (const c of appPreferences.notificationCategories ?? []) nonEmpty(c.label, `app-preferences category ${c.id}.label`);
for (const l of appPreferences.languages ?? []) {
  ref(/^[a-z]{2}$/.test(l.code ?? ''), `app-preferences: bad language code ${l.code}`);
  nonEmpty(l.label, `app-preferences language ${l.code}.label`);
  bool(l.isAvailable, `app-preferences language ${l.code}.isAvailable`);
}
ref((appPreferences.languages ?? []).some((l) => l.code === appPreferences.defaultLanguage && l.isAvailable), 'app-preferences.defaultLanguage must be an available language');

const contact = helpCenter.contact ?? {};
ref(contact.phone === null || /^\+\d{10,15}$/.test(contact.phone), 'help-center.contact.phone must be null or +<digits>');
ref(contact.whatsapp === null || /^\+\d{10,15}$/.test(contact.whatsapp), 'help-center.contact.whatsapp must be null or +<digits>');
ref(contact.email === null || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.email), 'help-center.contact.email must be null or an email');
nonEmpty(contact.hours, 'help-center.contact.hours');
ids(helpCenter.faqs ?? [], 'help-center.faqs');
for (const q of helpCenter.faqs ?? []) for (const k of ['category', 'question', 'answer']) nonEmpty(q[k], `help-center faq ${q.id}.${k}`);
ids(helpCenter.complaintCategories ?? [], 'help-center.complaintCategories');
ref((helpCenter.complaintCategories ?? []).length > 0, 'help-center.complaintCategories must not be empty');
for (const c of helpCenter.complaintCategories ?? []) nonEmpty(c.label, `help-center complaint ${c.id}.label`);

ids(legalDocuments, 'legal-documents');
exactly(legalDocuments, ['privacy', 'terms'], 'legal-documents');
for (const d of legalDocuments) {
  nonEmpty(d.title, `legal ${d.id}.title`);
  nonEmpty(d.version, `legal ${d.id}.version`);
  date(d.lastUpdated, `legal ${d.id}.lastUpdated`);
  ref(Array.isArray(d.sections) && d.sections.length > 0, `legal ${d.id}: sections required`);
  for (const sec of d.sections ?? []) {
    nonEmpty(sec.heading, `legal ${d.id} section heading`);
    nonEmpty(sec.body, `legal ${d.id} section body`);
  }
}

// ------------------------------------------------------------ Mock API (auth + tailor portal)
// Files under src/assets/mock-api are exact backend responses: success envelopes
// { success, status, message, data, pagination?, meta } and error envelopes.
const apiBase = 'src/assets/mock-api/';
// The app ships empty transactional seeds (orders, records…) for fresh testing; the unit-test copies with
// sample data live in src/app/testing/fixtures/mock-api. --test-fixtures validates those instead.
const fixtureBase = 'src/app/testing/fixtures/mock-api/';
const useTestFixtures = process.argv.includes('--test-fixtures');
const loadApi = (p) => JSON.parse(readFileSync((useTestFixtures && existsSync(fixtureBase + p) ? fixtureBase : apiBase) + p, 'utf8'));
const envelope = (body, name, { list = false } = {}) => {
  ref(body && body.success === true, `${name}: success must be true`);
  ref(Number.isInteger(body?.status) && body.status >= 200 && body.status < 300, `${name}: status must be 2xx`);
  ref(body?.message === null || typeof body?.message === 'string', `${name}: message must be a string or null`);
  ref(body?.meta && typeof body.meta.requestId === 'string' && ISO_TS.test(body.meta.timestamp ?? ''), `${name}: meta { requestId, timestamp } required`);
  if (list) {
    ref(Array.isArray(body?.data), `${name}: data must be an array`);
    const p = body?.pagination;
    ref(p && p.page === 1 && Number.isInteger(p.pageSize) && p.totalItems === body.data.length && p.totalPages === Math.max(1, Math.ceil(p.totalItems / p.pageSize)) && p.hasNext === p.totalPages > 1,
      `${name}: pagination must describe the data (page 1, totalItems, totalPages, hasNext)`);
  }
  return body?.data;
};
const ERROR_CODES = { 400: 'VALIDATION_FAILED', 401: 'UNAUTHORIZED', 403: 'FORBIDDEN', 404: 'NOT_FOUND', 409: 'CONFLICT', 422: 'VALIDATION_FAILED', 500: 'SERVER_ERROR' };
for (const [status, code] of Object.entries(ERROR_CODES)) {
  const e = loadApi(`errors/${status}.json`);
  ref(e.success === false && e.status === Number(status), `errors/${status}: success false and status ${status}`);
  ref(e.error?.code === code && (e.error.details === undefined || Array.isArray(e.error.details)), `errors/${status}: error { code: ${code}, details? }`);
  if (Number(status) === 422) ref(Array.isArray(e.error?.details) && e.error.details.every((d) => typeof d.field === 'string' && typeof d.message === 'string'), 'errors/422: details must list { field, message }');
  nonEmpty(e.message, `errors/${status}.message`);
}

// Login accounts: unique numbers, valid roles; addresses belong to one of them.
const ROLES = ['customer', 'tailor', 'staff', 'partner'];
ref(/^\d{6}$/.test(login.testOtp ?? ''), 'auth/login: testOtp must be 6 digits');
ref(Array.isArray(login.accounts) && login.accounts.length > 0, 'auth/login: accounts required');
const userIds = new Set();
const numbers = new Set();
for (const a of login.accounts ?? []) {
  const w = `auth/login account ${a.mobileNumber}`;
  ref(/^[6-9]\d{9}$/.test(a.mobileNumber ?? '') && !numbers.has(a.mobileNumber), `${w}: mobileNumber must be a unique 10-digit number`);
  numbers.add(a.mobileNumber);
  ref(a.user?.mobileNumber === a.mobileNumber && a.user?.countryCode === login.countryCode, `${w}: user.mobileNumber/countryCode must match`);
  ref(typeof a.user?.id === 'string' && !userIds.has(a.user.id), `${w}: user.id must be unique`);
  userIds.add(a.user?.id);
  ref(Array.isArray(a.user?.roles) && a.user.roles.length > 0 && a.user.roles.every((r) => ROLES.includes(r)), `${w}: roles must be a non-empty subset of ${ROLES.join(', ')}`);
  ref(ISO_TS.test(a.user?.createdAt ?? ''), `${w}: createdAt must be an ISO 8601 UTC timestamp`);
}
const userById = new Map((login.accounts ?? []).map((a) => [a.user.id, a.user]));

const tailorAccount = envelope(loadApi('tailor/me.json'), 'tailor/me');
ref(T.has(tailorAccount?.tailorId), `tailor/me: unknown tailorId ${tailorAccount?.tailorId}`);
ref(userById.get(tailorAccount?.userId)?.roles?.includes('tailor'), `tailor/me: userId ${tailorAccount?.userId} must be a login account with the tailor role`);
ref(Number.isInteger(tailorAccount?.commissionRateBps) && tailorAccount.commissionRateBps >= 0 && tailorAccount.commissionRateBps <= 10000, 'tailor/me: commissionRateBps must be 0–10000');

const lookups = envelope(loadApi('tailor/lookups.json'), 'tailor/lookups');
ref(Number.isInteger(lookups?.acceptWindowHours) && lookups.acceptWindowHours > 0, 'tailor/lookups: acceptWindowHours must be a positive integer');
const reasonCodes = new Set((lookups?.rejectReasons ?? []).map((r) => r.code));
ref(reasonCodes.size === (lookups?.rejectReasons ?? []).length && reasonCodes.size > 0, 'tailor/lookups: rejectReasons need unique codes');
for (const r of lookups?.rejectReasons ?? []) { nonEmpty(r.label, `reject reason ${r.code}.label`); bool(r.requiresNote, `reject reason ${r.code}.requiresNote`); }
const TRIAL_LOCATIONS = ['tailor_shop', 'customer_address'];
ref(JSON.stringify((lookups?.trialLocations ?? []).map((l) => l.code)) === JSON.stringify(TRIAL_LOCATIONS), 'tailor/lookups.trialLocations must list exactly: ' + TRIAL_LOCATIONS.join(', '));
for (const l of lookups?.trialLocations ?? []) nonEmpty(l.label, `trial location ${l.code}.label`);

const TAILOR_STATUSES = ['requested', 'accepted', 'rejected', 'expired', 'in_progress', 'trial_scheduled', 'ready', 'out_for_delivery', 'delivered', 'cancelled'];
const tailorOrders = envelope(loadApi('tailor/orders.json'), 'tailor/orders', { list: true }) ?? [];
const TO = ids(tailorOrders, 'tailor/orders');
const orderNumbers = new Set();
const itemIds = new Map();
for (const o of tailorOrders) {
  const w = `tailor order ${o.id}`;
  ref(T.has(o.tailorId), `${w}: unknown tailorId ${o.tailorId}`);
  ref(TAILOR_STATUSES.includes(o.status), `${w}: unknown status ${o.status}`);
  ref(/^TA-[0-9A-F]{8}$/.test(o.orderNumber ?? '') && !orderNumbers.has(o.orderNumber), `${w}: orderNumber must be a unique TA-XXXXXXXX`);
  orderNumbers.add(o.orderNumber);
  ref(o.statusHistory?.[0]?.status === 'requested' && o.statusHistory.at(-1)?.status === o.status, `${w}: statusHistory must start at requested and end at the current status`);
  for (let i = 0; i < (o.statusHistory ?? []).length; i++) {
    const h = o.statusHistory[i];
    ref(TAILOR_STATUSES.includes(h.status) && ISO_TS.test(h.at ?? ''), `${w}: bad statusHistory entry ${i}`);
    if (i) ref(h.at >= o.statusHistory[i - 1].at, `${w}: statusHistory must be in time order`);
  }
  ref(Array.isArray(o.items) && o.items.length > 0, `${w}: items required`);
  let total = 0;
  for (const it of o.items ?? []) {
    ref(A.has(it.articleId), `${w} item ${it.id}: unknown articleId ${it.articleId}`);
    ref(F.has(it.fabricId) && V.has(it.variantId), `${w} item ${it.id}: unknown fabric/variant`);
    ref(Number.isInteger(it.quantity) && it.quantity > 0, `${w} item ${it.id}: quantity must be a positive integer`);
    money(it.stitchingUnitPriceMinor, `${w} item ${it.id}: stitchingUnitPriceMinor`);
    asset(it.imageUrl, `${w} item ${it.id}`);
    ref(!itemIds.has(it.id), `${w}: duplicate item id ${it.id}`);
    itemIds.set(it.id, { order: o, item: it });
    total += it.stitchingUnitPriceMinor * it.quantity;
  }
  ref(o.stitchingTotalMinor === total, `${w}: stitchingTotalMinor ${o.stitchingTotalMinor} must equal the items (${total})`);
  ref(o.currency === bagCharges.currency, `${w}: currency must be ${bagCharges.currency}`);
  date(o.dueDate, `${w}.dueDate`);
  for (const k of ['requestedAt', 'respondBy', 'createdAt', 'updatedAt']) ref(ISO_TS.test(o[k] ?? ''), `${w}: ${k} must be an ISO 8601 UTC timestamp`);
  ref(Date.parse(o.respondBy) - Date.parse(o.requestedAt) === lookups.acceptWindowHours * 3_600_000, `${w}: respondBy must be requestedAt + ${lookups.acceptWindowHours}h`);
  const reached = new Set((o.statusHistory ?? []).map((h) => h.status));
  ref((o.acceptedAt !== null) === reached.has('accepted'), `${w}: acceptedAt must be set exactly when the order was accepted`);
  ref((o.deliveredAt !== null) === (o.status === 'delivered'), `${w}: deliveredAt must be set exactly when delivered`);
  ref((o.rejection !== null) === (o.status === 'rejected'), `${w}: rejection must be set exactly when rejected`);
  if (o.rejection) ref(reasonCodes.has(o.rejection.reasonCode), `${w}: unknown rejection reasonCode ${o.rejection.reasonCode}`);
  ref((o.trial !== null) === reached.has('trial_scheduled'), `${w}: trial must be set exactly when a trial was scheduled`);
  if (o.trial) ref(ISO_TS.test(o.trial.scheduledAt ?? '') && TRIAL_LOCATIONS.includes(o.trial.location), `${w}: trial { scheduledAt, location } invalid`);
  ref(/^\+91[6-9]\d{9}$/.test(o.customer?.phoneNumber ?? ''), `${w}: customer.phoneNumber must be E.164`);
  ref(/^[1-9]\d{5}$/.test(o.deliveryAddress?.postalCode ?? ''), `${w}: deliveryAddress.postalCode must be a 6-digit PIN code`);
}

// Measurement workflow tables (src/assets/mock-api/measurements).
// Partner (third-party measurement) companies, each run by a login account with the partner role.
const partners = envelope(loadApi('measurements/partner-companies.json'), 'measurements/partner-companies') ?? [];
ids(partners, 'measurements/partner-companies');
timestamps(partners, 'partner company');
for (const p of partners) {
  const w = `partner company ${p.id}`;
  ref(userById.get(p.adminUserId)?.roles?.includes('partner'), `${w}: adminUserId must be a login account with the partner role`);
  ref(/^\+91[6-9]\d{9}$/.test(p.phoneNumber ?? ''), `${w}: phoneNumber must be E.164`);
  ref(Array.isArray(p.serviceAreas) && p.serviceAreas.length > 0, `${w}: serviceAreas must be a non-empty list`);
  bool(p.isActive, `${w}.isActive`);
}
const staff =envelope(loadApi('measurements/staff.json'), 'measurements/staff') ?? [];
ids(staff, 'measurements/staff');
timestamps(staff, 'measurement staff');
const staffById = new Map(staff.map((x) => [x.id, x]));
for (const x of staff) {
  const w = `measurement staff ${x.id}`;
  ref(x.role === 'staff', `${w}: role must be staff`);
  ref(
    x.employerType === 'tailor' ? tailors.some((t) => t.id === x.employerId) : x.employerType === 'partner' && partners.some((p) => p.id === x.employerId),
    `${w}: employerType/employerId must name a known tailor or partner company`
  );
  ref(/^\+91[6-9]\d{9}$/.test(x.phoneNumber ?? ''), `${w}: phoneNumber must be E.164`);
  ref(staff.filter((y) => y.phoneNumber === x.phoneNumber).length === 1, `${w}: a phone number belongs to one staff record (one employer)`);
  bool(x.isActive, `${w}.isActive`);
}
const staffAccount = (login.accounts ?? []).find((a) => (a.user?.roles ?? []).includes('staff'));
ref(!!staffAccount && staff.some((x) => x.userId === staffAccount.user.id), 'login: the staff account must be linked to a measurement staff record');

const VISIT_STATUSES = ['scheduled', 'confirmed', 'in_progress', 'completed', 'cancelled'];
const assignments = envelope(loadApi('measurements/assignments.json'), 'measurements/assignments') ?? [];
ids(assignments, 'measurements/assignments');
timestamps(assignments, 'measurement assignment');
for (const a of assignments) {
  const w = `measurement assignment ${a.id}`;
  const order = tailorOrders.find((o) => o.id === a.tailorOrderId);
  ref(!!order && order.orderId === a.orderId && order.orderNumber === a.orderNumber && order.tailorId === a.tailorId, `${w}: must match tailor order ${a.tailorOrderId}`);
  ref(order?.status === 'accepted' || a.status === 'completed' || a.status === 'cancelled', `${w}: only accepted orders have open assignments`);
  const st = staffById.get(a.staffId);
  const employer = a.method === 'partner' ? ['partner', a.partnerCompanyId] : ['tailor', a.tailorId];
  if (a.method === 'tailor_self') ref(a.staffId === null, `${w}: a self-measurement job has no staffId`);
  else {
    ref(
      !!st && st.employerType === employer[0] && st.employerId === employer[1] && st.name === a.staffName && st.phoneNumber === a.staffPhone,
      `${w}: staff must work for the job's employer and match its name/phone`
    );
  }
  for (const v of a.visits ?? []) {
    ref(VISIT_STATUSES.includes(v.status) && ISO_TS.test(v.scheduledAt ?? '') && ['initial', 'correction'].includes(v.purpose), `${w}: bad visit ${v.id}`);
  }
}

const RECORD_STATUSES = ['draft', 'approval_pending', 'correction_requested', 'approved'];
const records = envelope(loadApi('measurements/records.json'), 'measurements/records') ?? [];
ids(records, 'measurements/records');
timestamps(records, 'measurement record');
const versionKeys = new Set();
for (const m of records) {
  const w = `measurement record ${m.id}`;
  const link = itemIds.get(m.orderItemId);
  ref(link && link.order.id === m.tailorOrderId && link.item.articleId === m.articleId, `${w}: must point to an item of ${m.tailorOrderId} with article ${m.articleId}`);
  ref(RECORD_STATUSES.includes(m.status) && ['staff_visit', 'saved_profile'].includes(m.source), `${w}: bad status/source`);
  const key = `${m.tailorOrderId}:${m.orderItemId}:${m.version}`;
  ref(!versionKeys.has(key), `${w}: duplicate version ${m.version} of the item`);
  versionKeys.add(key);
  const template = templateById.get(m.templateId);
  ref(!!template && template.articleId === m.articleId && template.version === m.templateVersion, `${w}: unknown templateId ${m.templateId}`);
  ref(m.unit === 'in' || m.unit === 'cm', `${w}: unit must be in or cm`);
  if (m.status !== 'draft') ref(ISO_TS.test(m.submittedAt ?? ''), `${w}: submittedAt required once submitted`);
  // Only the tailor approves: the review matches the status and names the deciding tailor.
  const reviewStatus = m.status === 'approved' ? 'approved' : m.status === 'correction_requested' ? 'correction_requested' : 'pending';
  ref(m.review?.status === reviewStatus, `${w}: review.status must be ${reviewStatus}`);
  ref(reviewStatus === 'pending' ? m.review?.reviewedBy === null : !!m.review?.reviewedBy?.userId && ISO_TS.test(m.review?.at ?? ''), `${w}: a decided review needs reviewedBy and at`);
  ref(!('customerApproval' in m), `${w}: customerApproval is replaced by the tailor's review`);
  ref(['manual', 'paper_photos', 'manual_with_photos'].includes(m.submissionMethod), `${w}: submissionMethod must be manual, paper_photos or manual_with_photos`);
  ref(Array.isArray(m.photos) && m.photos.every((p) => p.id && p.url && !String(p.url).startsWith('data:')), `${w}: photos must be { id, url } references`);
  if (m.status !== 'draft') ref((m.submissionMethod === 'manual') === ((m.photos ?? []).length === 0), `${w}: manual versions have no photos; photo versions have at least one`);
  const factor = m.unit === 'cm' ? 2.54 : 1;
  for (const f of template?.fields ?? []) {
    if (f.type === 'choice') {
      if (m.choices?.[f.id] !== undefined) ref(f.options.includes(m.choices[f.id]), `${w}: ${f.id} must be one of the options`);
      continue;
    }
    const v = m.values?.[f.id];
    if (f.required && m.status !== 'draft' && m.submissionMethod !== 'paper_photos') ref(typeof v === 'number', `${w}: missing required ${f.id}`);
    if (typeof v === 'number') ref(v >= f.minIn * factor - 0.05 && v <= f.maxIn * factor + 0.05, `${w}: ${f.id} ${v} outside the range`);
  }
  for (const k of Object.keys(m.values ?? {})) ref(template?.fields.some((f) => f.id === k), `${w}: unknown measurement ${k}`);
}
// Stitching starts only with every item approved.
for (const o of tailorOrders) {
  if (!['in_progress', 'trial_scheduled', 'ready', 'out_for_delivery', 'delivered'].includes(o.status)) continue;
  for (const it of o.items) {
    const latest = records.filter((r) => r.tailorOrderId === o.id && r.orderItemId === it.id && r.status !== 'draft').sort((a, b) => b.version - a.version)[0];
    ref(latest?.status === 'approved', `tailor order ${o.id} item ${it.id}: stitching started without approved measurements`);
  }
  for (const it of o.items) ref(!('measurementProfileId' in it), `tailor order ${o.id} item ${it.id}: measurementProfileId is replaced by the measurement records`);
}
const choices = envelope(loadApi('measurements/method-choices.json'), 'measurements/method-choices') ?? [];
ids(choices, 'measurements/method-choices');
for (const c of choices) ref(c.id === `${c.tailorOrderId}:${c.orderItemId}` && ['saved', 'visit'].includes(c.method), `method choice ${c.id}: bad id or method`);

const TXN_TYPES = ['order_earning', 'payout'];
const TXN_STATUSES = ['pending', 'processing', 'paid', 'failed'];
const txns = envelope(loadApi('tailor/earnings/transactions.json'), 'tailor/earnings/transactions', { list: true }) ?? [];
ids(txns, 'tailor/earnings/transactions');
for (const t of txns) {
  const w = `transaction ${t.id}`;
  ref(TXN_TYPES.includes(t.type) && TXN_STATUSES.includes(t.status), `${w}: bad type/status`);
  ref(t.tailorId === tailorAccount.tailorId, `${w}: tailorId must be ${tailorAccount.tailorId}`);
  for (const k of ['grossMinor', 'platformFeeMinor', 'netMinor']) money(t[k], `${w}.${k}`);
  ref(t.netMinor === t.grossMinor - t.platformFeeMinor, `${w}: netMinor must be grossMinor - platformFeeMinor`);
  ref(ISO_TS.test(t.createdAt ?? '') && (t.settledAt === null || ISO_TS.test(t.settledAt)), `${w}: createdAt/settledAt must be ISO timestamps`);
  ref((t.settledAt !== null) === (t.status === 'paid'), `${w}: settledAt must be set exactly when paid`);
  if (t.type === 'order_earning') {
    const o = TO.get(t.tailorOrderId);
    ref(o && o.status === 'delivered' && o.tailorId === t.tailorId, `${w}: must reference a delivered order of the tailor`);
    if (o) {
      ref(t.grossMinor === o.stitchingTotalMinor, `${w}: grossMinor must equal the order's stitchingTotalMinor`);
      ref(t.platformFeeMinor === Math.round((o.stitchingTotalMinor * tailorAccount.commissionRateBps) / 10000), `${w}: platformFeeMinor must be the commission (${tailorAccount.commissionRateBps} bps)`);
    }
  } else {
    ref(t.tailorOrderId === null && t.platformFeeMinor === 0, `${w}: payouts have no order and no fee`);
  }
}

const NOTIFICATION_TYPES = ['order_request', 'order_cancelled', 'trial_reminder', 'delivery_due', 'payout_sent'];
const tailorNotifications = envelope(loadApi('tailor/notifications.json'), 'tailor/notifications', { list: true }) ?? [];
ids(tailorNotifications, 'tailor/notifications');
for (const n of tailorNotifications) {
  const w = `tailor notification ${n.id}`;
  ref(NOTIFICATION_TYPES.includes(n.type), `${w}: unknown type ${n.type}`);
  ref(n.tailorId === tailorAccount.tailorId, `${w}: tailorId must be ${tailorAccount.tailorId}`);
  ref(ISO_TS.test(n.createdAt ?? '') && (n.readAt === null || ISO_TS.test(n.readAt)), `${w}: createdAt/readAt must be ISO timestamps`);
  if (n.tailorOrderId !== null) ref(TO.get(n.tailorOrderId)?.orderNumber === n.orderNumber, `${w}: orderNumber must match order ${n.tailorOrderId}`);
  ref(n.type === 'payout_sent' ? n.amountMinor !== null && n.tailorOrderId === null : n.tailorOrderId !== null, `${w}: payouts carry amountMinor; others reference an order`);
}

// Tailor registration: profiles, shops, accounts, uploaded images, the sign-up users table and the states list.
const indiaStates = load('settings/india-states.json');
const STATE_NAMES = new Set(indiaStates?.states ?? []);
ref(indiaStates?.countryCode === 'IN' && STATE_NAMES.size === (indiaStates?.states ?? []).length && STATE_NAMES.size >= 36, 'india-states: 36+ unique state / union territory names required');
for (const [prefix, state] of Object.entries(indiaStates?.pinPrefixes ?? {})) {
  ref(/^[1-9]\d{1,5}$/.test(prefix) && STATE_NAMES.has(state), `india-states: pinPrefixes ${prefix} must be 2–6 digits and name a listed state`);
}
const regSettings = envelope(loadApi('tailor/registration-settings.json'), 'tailor/registration-settings');
ref(Number.isInteger(regSettings?.commissionRateBps) && regSettings.commissionRateBps >= 0 && regSettings.commissionRateBps <= 10000, 'tailor/registration-settings: commissionRateBps must be 0–10000');
ref(['daily', 'weekly', 'monthly'].includes(regSettings?.payoutSchedule), 'tailor/registration-settings: payoutSchedule must be daily, weekly or monthly');
const signUps = envelope(loadApi('auth/users.json'), 'auth/users', { list: true }) ?? [];
ids(signUps, 'auth/users');
const mediaRows = envelope(loadApi('media/images.json'), 'media/images', { list: true }) ?? [];
ids(mediaRows, 'media/images');
const regAccounts = envelope(loadApi('tailor/accounts.json'), 'tailor/accounts', { list: true }) ?? [];
ids(regAccounts, 'tailor/accounts');
const PROFILE_STATUSES = ['NOT_STARTED', 'IN_PROGRESS', 'SUBMITTED', 'COMPLETED', 'REJECTED'];
const PROFILE_STEPS = ['personal', 'shop', 'address', 'photos', 'review'];
const imageRef = (r) => r === null || (r && typeof r.id === 'string' && typeof r.url === 'string' && r.url.length > 0 && !r.url.startsWith('data:'));
const tailorProfiles = envelope(loadApi('tailor/profiles.json'), 'tailor/profiles', { list: true }) ?? [];
ids(tailorProfiles, 'tailor/profiles');
const tailorShops = envelope(loadApi('tailor/shops.json'), 'tailor/shops', { list: true }) ?? [];
const SH = ids(tailorShops, 'tailor/shops');
const profileUsers = new Set();
for (const p of tailorProfiles) {
  const w = `tailor profile ${p.id}`;
  ref(!profileUsers.has(p.userId), `${w}: one profile per user (${p.userId})`);
  profileUsers.add(p.userId);
  ref(PROFILE_STATUSES.includes(p.profileStatus) && PROFILE_STEPS.includes(p.currentStep), `${w}: unknown profileStatus / currentStep`);
  ref(p.isProfileComplete === (p.profileStatus === 'COMPLETED'), `${w}: isProfileComplete must match COMPLETED`);
  ref(imageRef(p.profileImage), `${w}: profileImage must be { id, url } (no Base64) or null`);
  const shop = SH.get(p.shopId);
  ref(shop && shop.profileId === p.id && shop.tailorId === p.tailorId, `${w}: shopId must reference its shop (same tailorId)`);
  if (p.profileStatus === 'COMPLETED') {
    ref(T.has(p.tailorId), `${w}: a completed profile needs a directory tailor (${p.tailorId})`);
    ref(userById.get(p.userId)?.roles?.includes('tailor') && userById.get(p.userId)?.mobileNumber === p.mobileNumber, `${w}: userId must be a tailor login account with the same mobile number`);
    ref(p.profileImage && typeof p.fullName === 'string' && p.fullName.trim().length > 0, `${w}: completed profiles need fullName and profileImage`);
  }
  ref(ISO_TS.test(p.createdAt ?? '') && ISO_TS.test(p.updatedAt ?? ''), `${w}: createdAt/updatedAt must be ISO timestamps`);
}
for (const sh of tailorShops) {
  const w = `tailor shop ${sh.id}`;
  ref(STATE_NAMES.has(sh.state), `${w}: state must be one of india-states`);
  ref(/^[1-9]\d{5}$/.test(sh.pinCode ?? ''), `${w}: pinCode must be 6 digits`);
  ref(sh.contactNumber === null || /^\+91[6-9]\d{9}$/.test(sh.contactNumber), `${w}: contactNumber must be E.164 (+91…) or null`);
  ref(imageRef(sh.logo) && Array.isArray(sh.images) && sh.images.every(imageRef), `${w}: logo / images must be image references`);
  ref(sh.openingHours === null || (sh.openingHours.open < sh.openingHours.close), `${w}: openingHours must open before closing`);
}

// Tailor capacity: shop hours (used for trial booking).
for (const c of capacity) {
  if (c.workingHours === undefined) continue;
  const hhmm = /^([01]\d|2[0-3]):[0-5]\d$/;
  ref(hhmm.test(c.workingHours.start ?? '') && hhmm.test(c.workingHours.end ?? '') && c.workingHours.start < c.workingHours.end, `tailor-capacity ${c.id}: workingHours must be HH:mm with start < end`);
}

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
console.log(`Mock data OK${useTestFixtures ? " (unit-test fixtures)" : ""}: ${articles.length} articles, ${categories.length} categories, ${fabrics.length} fabrics, ${variants.length} variants, ${images.length} images, ${premium.length} premium fabrics, ${tailors.length} tailors, ${(autoRules.rules ?? []).length} auto-assign rules, ${pricing.length} tailor prices, ${master.length} stitching standards, ${capacity.length} tailor capacities, ${workload.length} workloads, ${(calendar.holidays ?? []).length} holidays, ${(calendar.tailorLeaves ?? []).length} tailor leaves, ${addresses.length} saved addresses, ${(paymentSettings.methods ?? []).length} payment methods, ${(orderStatuses.statuses ?? []).length} order statuses, ${orders.length} server orders, ${measurementTemplates.length} measurement templates, ${(helpCenter.faqs ?? []).length} FAQs, ${legalDocuments.length} legal documents; mock API: ${(login.accounts ?? []).length} login accounts, ${tailorOrders.length} tailor orders, ${staff.length} measurement staff, ${assignments.length} measurement assignments, ${records.length} measurement records, ${txns.length} earning transactions, ${tailorNotifications.length} tailor notifications, ${Object.keys(ERROR_CODES).length} error envelopes`);
