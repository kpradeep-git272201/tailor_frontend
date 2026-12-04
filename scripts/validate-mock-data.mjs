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

if (errors.length) {
  console.error(`Mock data: ${errors.length} problem(s)\n - ` + errors.join('\n - '));
  process.exit(1);
}
console.log(`Mock data OK: ${articles.length} articles, ${categories.length} categories, ${fabrics.length} fabrics, ${variants.length} variants, ${images.length} images`);
