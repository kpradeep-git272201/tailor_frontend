// Validates the mock JSON datasets: unique ids, every id reference resolves, images exist.
// Usage: npm run validate:mock-data   (exits 1 on any problem)
import { readFileSync, existsSync } from 'node:fs';

const base = 'src/assets/mock-data/';
const load = (p) => JSON.parse(readFileSync(base + p, 'utf8'));
const articles = load('articles/articles.json');
const categories = load('fabric/fabric-categories.json');
const fabrics = load('fabric/fabrics.json');
const variants = load('fabric/fabric-variants.json');
const images = load('fabric/fabric-images.json');
const bagCharges = load('bag/bag-charges.json');
const tailors = load('tailors/tailors.json');
const schedules = load('tailors/tailor-schedules.json');
const autoRules = load('tailors/auto-assign-rules.json');
const pricing = load('tailors/tailor-pricing.json');

const errors = [];
const ids = (list, name) => {
  const map = new Map();
  for (const item of list) {
    if (typeof item.id !== 'string' || !item.id) errors.push(`${name}: record without id`);
    else if (map.has(item.id)) errors.push(`${name}: duplicate id "${item.id}"`);
    map.set(item.id, item);
  }
  return map;
};
const A = ids(articles, 'articles'), C = ids(categories, 'fabric-categories'), F = ids(fabrics, 'fabrics');
const V = ids(variants, 'fabric-variants');
ids(images, 'fabric-images');
const ref = (ok, msg) => { if (!ok) errors.push(msg); };
const asset = (url, where) => ref(existsSync('src/' + url), `${where}: missing file ${url}`);

for (const a of articles) {
  asset(a.image, `article ${a.id}`);
  for (const c of a.categoryIds) ref(C.has(c), `article ${a.id}: unknown categoryId "${c}"`);
}
for (const c of categories) asset(c.image, `category ${c.id}`);
for (const f of fabrics) {
  ref(A.has(f.articleId), `fabric ${f.id}: unknown articleId "${f.articleId}"`);
  ref(C.has(f.categoryId), `fabric ${f.id}: unknown categoryId "${f.categoryId}"`);
  ref(!A.has(f.articleId) || A.get(f.articleId).categoryIds.includes(f.categoryId),
    `fabric ${f.id}: category "${f.categoryId}" is not offered by ${f.articleId}`);
  const own = variants.filter((v) => v.fabricId === f.id);
  ref(own.length > 0, `fabric ${f.id}: no variant`);
  ref(own.filter((v) => v.isDefault).length === 1, `fabric ${f.id}: needs exactly one default variant`);
}
for (const v of variants) {
  ref(F.has(v.fabricId), `variant ${v.id}: unknown fabricId "${v.fabricId}"`);
  ref(images.some((i) => i.variantId === v.id), `variant ${v.id}: no images`);
}
for (const i of images) {
  ref(V.has(i.variantId), `image ${i.id}: unknown variantId "${i.variantId}"`);
  asset(i.url, `image ${i.id}`);
}

for (const key of ['deliveryCharge', 'handlingCharge']) {
  ref(typeof bagCharges[key] === 'number' && bagCharges[key] >= 0, `bag-charges: ${key} must be a number >= 0`);
}

const T = ids(tailors, 'tailors');
for (const s of schedules) {
  ref(T.has(s.tailorId), `tailor-schedules: unknown tailorId ${s.tailorId}`);
  ref(/^\d{4}-\d{2}-\d{2}$/.test(s.tentativeDeliveryDate ?? ''), `tailor-schedules: ${s.tailorId} needs tentativeDeliveryDate as yyyy-MM-dd`);
}
ref(T.has(autoRules.defaultTailorId), `auto-assign-rules: unknown defaultTailorId ${autoRules.defaultTailorId}`);
for (const rule of autoRules.rules ?? []) {
  ref(A.has(rule.articleId), `auto-assign-rules: unknown articleId ${rule.articleId}`);
  ref(T.has(rule.tailorId), `auto-assign-rules: unknown tailorId ${rule.tailorId}`);
}

// Stitching prices: one active record per tailor + article, integer ₹ amounts.
ids(pricing, 'tailor-pricing');
const activePrice = new Map();
for (const p of pricing) {
  ref(T.has(p.tailorId), `tailor-pricing ${p.id}: unknown tailorId ${p.tailorId}`);
  ref(A.has(p.articleId), `tailor-pricing ${p.id}: unknown articleId ${p.articleId}`);
  ref(Number.isInteger(p.stitchingPrice) && p.stitchingPrice >= 0, `tailor-pricing ${p.id}: stitchingPrice must be an integer >= 0`);
  ref(p.currency === bagCharges.currency, `tailor-pricing ${p.id}: currency ${p.currency} differs from bag-charges ${bagCharges.currency}`);
  ref(typeof p.isActive === 'boolean', `tailor-pricing ${p.id}: isActive must be a boolean`);
  if (!p.isActive) continue;
  const key = `${p.tailorId}|${p.articleId}`;
  ref(!activePrice.has(key), `tailor-pricing: more than one active price for ${p.tailorId} + ${p.articleId}`);
  activePrice.set(key, p.stitchingPrice);
}
for (const rule of autoRules.rules ?? []) {
  ref(activePrice.has(`${rule.tailorId}|${rule.articleId}`), `auto-assign-rules: ${rule.tailorId} has no active price for ${rule.articleId}`);
}
// The "From ₹…" shown on the Tailors page must match the tailor's cheapest active price.
for (const t of tailors) {
  const own = [...activePrice].filter(([k]) => k.startsWith(t.id + '|')).map(([, v]) => v);
  if (t.startingPrice !== undefined && own.length) {
    ref(Math.min(...own) === t.startingPrice, `tailor ${t.id}: startingPrice ${t.startingPrice} differs from cheapest active stitching price ${Math.min(...own)}`);
  }
}

if (errors.length) {
  console.error(`Mock data: ${errors.length} problem(s)\n - ` + errors.join('\n - '));
  process.exit(1);
}
console.log(`Mock data OK: ${articles.length} articles, ${categories.length} categories, ${fabrics.length} fabrics, ${variants.length} variants, ${images.length} images, ${tailors.length} tailors, ${schedules.length} tailor schedules, ${(autoRules.rules ?? []).length} auto-assign rules, ${pricing.length} tailor prices`);
