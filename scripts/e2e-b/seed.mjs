// Test data builders. Everything is written to the emulator only.
import { fs, emailSignUp, vendorApi, phoneSignUp, shopApi } from './lib.mjs';

export const GSTIN = '29ABCDE1234F1Z5';

export const APPLICATION = (n, over = {}) => ({
  storeName: `E2E Store ${n}`,
  ownerName: `Owner ${n}`,
  contactNumber: `98765432${String(10 + n).slice(-2)}`,
  gstNumber: GSTIN,
  businessRegistrationNumber: `REG-${1000 + n}`,
  streetAddress: `${n} Test Street, Indiranagar`,
  city: 'Bengaluru',
  state: 'Karnataka',
  pincode: '560001',
  servicePincodes: ['560001', '560034'],
  operatingHours: { openTime: '09:00', closeTime: '21:00', isOpenToday: true },
  categories: ['skincare'],
  pan: 'ABCDE1234F',
  bank: { holderName: `Owner ${n}`, bankName: 'HDFC Bank', ifsc: 'HDFC0001234', accLast4: '1234' },
  ...over,
});

// A vendor account (Firebase email + password, verified) that has submitted an application.
export async function makeVendor(n, over = {}) {
  const v = await emailSignUp(`vendor${n}@e2e-b.test`, 'Passw0rd!vendor');
  const res = await vendorApi('POST', '/application', v.idToken, APPLICATION(n, over));
  return { ...v, n, appId: `VAPP-${v.uid}`, applyStatus: res.status, applyBody: res.json };
}

// Published products with platform stock. id -> price / stock.
export async function seedProducts() {
  const base = { brandName: 'GlowBrand', category: 'Serums', volume: '30 ml', pictures: ['https://example.com/p.jpg'], availability: ['COD'], brandDiscount: 0, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
  const rows = {
    'p-serum': { ...base, productName: 'Serum One', brandPrice: 500, stock: 20, status: 'PUBLISHED' },
    'p-cream': { ...base, productName: 'Cream Two', brandPrice: 300, stock: 10, status: 'PUBLISHED' },
    'p-hidden': { ...base, productName: 'Hidden Three', brandPrice: 250, stock: 10, status: 'HIDDEN' },
    'p-nostock': { ...base, productName: 'Empty Four', brandPrice: 100, stock: 0, status: 'PUBLISHED' },
  };
  for (const [id, d] of Object.entries(rows)) await fs.collection('products').doc(id).set(d);
  return rows;
}

// A phone-verified customer with a profile document.
export async function makeCustomer(phone = '+919812345678') {
  const c = await phoneSignUp(phone);
  await shopApi('GET', '/profile', c.idToken);
  return c;
}

export const ADDRESS = (pincode = '560001') => ({ name: 'Test Customer', phone: '9812345678', fullAddress: '12 MG Road, Block A', city: 'Bengaluru', pincode, area: 'Indiranagar', landmark: 'Near park' });

export async function placeOrder(customer, items, pincode = '560001', extra = {}) {
  return shopApi('POST', '/orders', customer.idToken, { paymentMethod: 'COD', items, address: ADDRESS(pincode), ...extra });
}

// Creates vendors, waits out the vendor API's 30 s per-instance state cache, approves them through the admin gates and
// returns them ready (so the first vendor call already sees APPROVED). specs: [{ n, over }]
import { sleep } from './lib.mjs';
export async function approvedVendors(sa, specs) {
  const t0 = Date.now();
  const list = [];
  for (const s of specs) list.push(await makeVendor(s.n, s.over ?? {}));
  const wait = 31500 - (Date.now() - t0);
  if (wait > 0) await sleep(wait);
  for (const v of list) {
    await sa.rpc('startReview', v.appId, 'x');
    await sa.rpc('setDocument', v.appId, 'Bank proof', 'PRESENT', 'ok', 'x');
    await sa.rpc('setKyc', v.appId, 'VERIFIED', 'ok', 'x');
    const r = await sa.rpc('decideApplication', v.appId, 'APPROVE', 'ok', 'x');
    if (!r.ok) throw new Error('approve failed ' + r.error);
  }
  return list;
}
