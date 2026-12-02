// Module 4: Catalogue. Admin product add/edit/hide -> what the shop prices and sells; vendor inventory; website product
// page; the SKU / price anomaly features (admin-only data).
import { check, fs, get, http, SHOP_URL, vendorApi, shopApi, sleep } from '../lib.mjs';
import { makeCustomer, placeOrder, seedProducts } from '../seed.mjs';

const M = 'M4 Catalogue';
let phoneSeq = 0;
// The shop allows 3 orders per customer per 10 minutes, so each order uses a fresh phone-verified customer.
const oneOrder = async (items, pincode = '560001') => placeOrder(await makeCustomer(`+91981230${String(4000 + ++phoneSeq)}`), items, pincode);

const PRODUCT = (over = {}) => ({
  productName: 'Catalogue Serum', category: 'Serums', volume: '30 ml', brandName: 'E2E Brand', brandPrice: 800, brandDiscount: 0,
  productDescription: 'Test product', availability: ['COD'], pictures: ['https://example.com/a.jpg'], ...over,
});

export async function run(ctx) {
  const sa = ctx.staff.super_admin;
  await seedProducts();

  // ---- Add ----
  const add = await sa.post('/api/admin/products', PRODUCT());
  const pid = add.json?.id;
  check(M, '4.01', 'Admin adds a product (POST /api/admin/products)', add.status === 200 && !!pid, `${add.status} ${pid ?? add.text.slice(0, 100)}`);
  const doc = await get(`products/${pid}`);
  check(M, '4.02', 'Shop products/{id} written PUBLISHED with brandPrice 800', doc?.status === 'PUBLISHED' && doc?.brandPrice === 800 && doc?.productName === 'Catalogue Serum', JSON.stringify({ s: doc?.status, p: doc?.brandPrice }));
  const noStock = await oneOrder([{ productId: pid, quantity: 1 }]);
  check(M, '4.03', 'A product with no stock field is orderable (untracked) and priced at 800 from the catalogue', noStock.status === 200 && noStock.json?.pricing?.itemTotal === 800, `${noStock.status} ${JSON.stringify(noStock.json?.pricing ?? noStock.json)}`);

  // ---- Edit price and name ----
  const edit = await sa.patch(`/api/admin/products/${pid}`, PRODUCT({ productName: 'Catalogue Serum Pro', brandPrice: 650 }));
  check(M, '4.04', 'Admin edits name and price (PATCH)', edit.status === 200, `${edit.status} ${edit.text.slice(0, 100)}`);
  await fs.doc(`products/${pid}`).update({ stock: 5 });
  const afterEdit = await get(`products/${pid}`);
  check(M, '4.05', 'Edit keeps status and stock; sets updatedBy', afterEdit?.status === 'PUBLISHED' && afterEdit?.stock === 5 && !!afterEdit?.updatedBy?.name, JSON.stringify({ s: afterEdit?.status, st: afterEdit?.stock, by: afterEdit?.updatedBy?.name }));
  const o2 = await oneOrder([{ productId: pid, quantity: 2 }]);
  const od = await get(`orders/${o2.json?.orderId}`);
  check(M, '4.06', 'New order is priced at the edited price (650 x2 = 1300) with the new name', o2.status === 200 && od?.pricing?.itemTotal === 1300 && od?.items?.[0]?.productName === 'Catalogue Serum Pro', JSON.stringify({ t: od?.pricing?.itemTotal, n: od?.items?.[0]?.productName }));
  const sa5 = await get(`products/${pid}`);
  check(M, '4.07', 'Order decrements platform stock (5 -> 3)', sa5?.stock === 3, `stock ${sa5?.stock}`);
  const over = await oneOrder([{ productId: pid, quantity: 4 }]);
  check(M, '4.08', 'Ordering more than the stock is refused (OUT_OF_STOCK)', over.status === 409 && over.json?.code === 'OUT_OF_STOCK', `${over.status} ${over.json?.code}`);
  const zero = await oneOrder([{ productId: 'p-nostock', quantity: 1 }]);
  check(M, '4.09', 'Stock 0 product is refused', zero.status === 409, `${zero.status} ${zero.json?.code}`);
  const badPrice = await sa.patch(`/api/admin/products/${pid}`, PRODUCT({ brandPrice: -5 }));
  check(M, '4.10', 'Price below 1 is refused by the admin', badPrice.status === 400, `${badPrice.status} ${badPrice.json?.error}`);

  // ---- Hide / show ----
  const hide = await sa.patch(`/api/admin/products/${pid}`, { status: 'HIDDEN' });
  const hiddenOrder = await oneOrder([{ productId: pid, quantity: 1 }]);
  check(M, '4.11', 'Hidden product is not orderable (409 UNAVAILABLE)', hide.status === 200 && hiddenOrder.status === 409, `hide ${hide.status}; order ${hiddenOrder.status} ${hiddenOrder.json?.code}`);
  const seedHidden = await oneOrder([{ productId: 'p-hidden', quantity: 1 }]);
  check(M, '4.12', 'A product seeded HIDDEN is not orderable either', seedHidden.status === 409, `${seedHidden.status}`);
  if (ctx.ordV) {
    const put = await vendorApi('PUT', '/inventory', ctx.ordV.V1.idToken, { items: [{ productId: pid, stock: 3, isAvailable: true }] });
    check(M, '4.13', 'Vendor cannot stock a hidden product (PRODUCT_NOT_PUBLISHED)', put.status === 409 && put.json?.code === 'PRODUCT_NOT_PUBLISHED', `${put.status} ${put.json?.code}`);
  } else check(M, '4.13', 'Vendor cannot stock a hidden product', false, 'needs m02 vendors (run --only m02,m04)', { skip: true });
  const show = await sa.patch(`/api/admin/products/${pid}`, { status: 'PUBLISHED' });
  const back = await oneOrder([{ productId: pid, quantity: 1 }]);
  check(M, '4.14', 'Republished product is orderable again', show.status === 200 && back.status === 200, `show ${show.status}; order ${back.status}`);

  // ---- What reads products ----
  const page = await http(SHOP_URL, 'GET', `/product/${pid}`);
  check(M, '4.15', 'Website product page /product/{id} reflects the admin edit (name)', page.status === 200 && /Catalogue Serum Pro/.test(page.text), `status ${page.status}; has new name: ${/Catalogue Serum Pro/.test(page.text)}`);
  const apiList = await http(SHOP_URL, 'GET', '/api/shop/products');
  check(M, '4.16', 'A /api/shop/products listing endpoint exists', apiList.status === 200, `status ${apiList.status}: the shop has no products list route; the app reads Firestore products directly (not testable over HTTP here)`, { gap: true, skip: apiList.status !== 200 });

  // ---- Roles on the product routes ----
  const staffSupport = ctx.staff.support;
  const sdenied = await staffSupport.patch(`/api/admin/products/${pid}`, { status: 'HIDDEN' });
  check(M, '4.17', 'Support role cannot edit or hide products (403)', sdenied.status === 403, `${sdenied.status}`);
  const inv = await ctx.staff.inventory.post('/api/admin/products', PRODUCT({ productName: 'Inventory Added' }));
  check(M, '4.18', 'Inventory Manager may add products (catalogue.create, by role design)', inv.status === 200, `${inv.status}`);
  const anPost = await ctx.staff.analyst.post('/api/admin/products', PRODUCT({ productName: 'Nope' }));
  check(M, '4.18b', 'Analyst cannot add products (403)', anPost.status === 403, `${anPost.status}`);

  // ---- SKU / price anomaly features (admin-only collections) ----
  const P = (id, barcode, name = 'Sample Cream') => ({ id, brand: 'AnomBrand', name, category: 'Moisturizers', variant: '50 ml', barcode, mrp: 1000, taxRate: 18, storage: 'Room temperature', subcategory: 'Cream', description: 'd', ingredients: 'i', claimsVerified: false, recalled: false, restricted: false });
  const c1 = await sa.rpc('createProduct', P('GV-AN-1', '8901000000011'), 'seed', 'x');
  const c2 = await sa.rpc('createProduct', P('GV-AN-2', '8901000000028'), 'seed duplicate', 'x');
  const dupBarcode = await sa.rpc('createProduct', P('GV-AN-3', '8901000000011', 'Other'), 'dup barcode', 'x');
  check(M, '4.19', 'Admin createProduct (admin catalogue) accepts valid, refuses duplicate barcode', c1.ok && c2.ok && !dupBarcode.ok, `${c1.error ?? ''} ${c2.error ?? ''} | ${dupBarcode.error ?? 'dup accepted'}`);
  const dups = await sa.rpc('listDuplicateGroups');
  check(M, '4.20', 'Duplicate detection groups GV-AN-1 and GV-AN-2', (dups.result ?? []).some((g) => g.includes('GV-AN-1') && g.includes('GV-AN-2')), JSON.stringify(dups.result));
  const mapped = await sa.rpc('mapVendorSku', 'VAPP-demo', 'GV-AN-1', 'VSKU-1', 'Map for test', 'x');
  check(M, '4.21', 'mapVendorSku creates a listing (inactive, at MRP)', mapped.ok && mapped.result?.price === 1000 && mapped.result?.active === false, mapped.error ?? JSON.stringify(mapped.result));
  const lp = await sa.rpc('setListingPrice', 'VAPP-demo', 'GV-AN-1', 300, 'Below half MRP', 'x');
  const an = await sa.rpc('listPriceAnomalies');
  check(M, '4.22', 'Price anomaly: listing at 300 vs MRP 1000 is flagged', lp.ok && (an.result ?? []).some((x) => x.sku === 'GV-AN-1' && x.price === 300), JSON.stringify(an.result));
  const over2 = await sa.rpc('setListingPrice', 'VAPP-demo', 'GV-AN-1', 1500, 'above mrp', 'x');
  check(M, '4.23', 'Listing price above MRP refused', !over2.ok, over2.error);
  const shopProd = await get('products/GV-AN-1');
  check(M, '4.24', 'Admin-catalogue products/listings do NOT reach the shop (admin-only collections; no shop reader)', shopProd === null, `shop products/GV-AN-1 exists: ${shopProd !== null}; admin_catalogue has it: ${(await get('admin_catalogue/GV-AN-1')) !== null}`, { gap: true });
  await sleep(10);
}
