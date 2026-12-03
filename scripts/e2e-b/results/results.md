### M12 Vendor portal (44 pass, 0 fail, 0 skipped, 0 info)

| # | Check | Result | Evidence |
|---|---|---|---|
| 12.01 | Application stores PAN last 4, masked bank, address, hours, service pincodes | PASS | {"pan":"234F","ifsc":"HDFC0••••34"} |
| 12.02 | Application document holds no full PAN, no full account number, no full IFSC | PASS | {"holderName":"Owner 31","bankName":"HDFC Bank","ifsc":"HDFC0••••34","accLast4":"1234"} |
| 12.03 | Admin Vendors screen derives KYC PENDING from the stored PAN and bank | PASS | kyc PENDING |
| 12.04 | Upload refuses a non-image type, an oversize file and a fake image | PASS | 400/413/400 |
| 12.05 | Vendor uploads Bank proof and PAN card | PASS | 200 200 |
| 12.06 | File content lives in the documents subcollection, never in the application document | PASS | summary 2 |
| 12.07 | Admin Vendors shows Bank proof and PAN card as PRESENT from the upload | PASS | {"PAN card":"PRESENT","GST certificate":"PRESENT","Shop licence":"PRESENT","Bank proof":"PRESENT"} |
| 12.08 | Admin can open a vendor document (audited, staff only) | PASS |  |
| 12.09 | An analyst cannot open vendor documents | PASS | Not permitted: Analyst cannot perform vendor.review. |
| 12.10 | Admin requests a document | PASS |  |
| 12.11 | Vendor status screen data shows DOCUMENTS_REQUESTED with the missing list | PASS | ["GST certificate"] |
| 12.12 | Vendor re-uploads the requested document and goes back to review | PASS | 200 resubmitted true |
| 12.13 | Application returns to SUBMITTED after the re-upload | PASS | SUBMITTED |
| 12.14 | Stock line keeps batch and expiry, and a save without them keeps them | PASS | {"productId":"p-serum","variantId":null,"stock":10,"isAvailable":true,"updatedAt":1796297445262,"lastRestockedAt":1796297445262,"batchNo":"B-42","expiryDate":"2027-06-30"} |
| 12.15 | A bad expiry date is refused | PASS | 400 |
| 12.16 | Batch and expiry survive a plain stock edit | PASS | {"b":"B-42","e":"2027-06-30"} |
| 12.17 | Offer carries an expiry time (placed + 10 minutes) for the countdown | PASS | {"e":1796298046237,"p":1796297446237} |
| 12.18 | Vendor accepts the order (stock 10 -> 8) | PASS | 200 |
| 12.19 | Give-back needs a valid reason | PASS | 400 |
| 12.20 | Give-back returns the order to PLACED, unassigned, with the reason recorded | PASS | 200 PLACED |
| 12.21 | Give-back returns the vendor stock (back to 10) | PASS | stock 10 |
| 12.22 | The order is offered again to the other store but not to the one that gave it back | PASS |  |
| 12.23 | Pickup code cannot be confirmed before the order is ready | PASS | 409 INVALID_STATE |
| 12.24 | Ready for pickup issues a 6-digit code; the order stores only a hash | PASS | code issued |
| 12.25 | Another store cannot read the pickup code (404) | PASS | 404 |
| 12.26 | A wrong code is refused and counted | PASS | 400 That code does not match. 7 tries left. |
| 12.27 | Admin overlay shows the order as ready for pickup while the shop says READY_FOR_PICKUP | PASS | shop READY_FOR_PICKUP, admin READY_FOR_PICKUP |
| 12.28 | Right code confirms the handover (verifiedAt set, status unchanged, timeline event) | PASS | 200 |
| 12.29 | Once handed over the code is no longer shown | PASS | {"orderId":"GV-261203-B49709","status":"READY_FOR_PICKUP","code":null,"verifiedAt":1796297458045,"ok":true} |
| 12.30 | Going offline with a reason stores pauseReason and pausedAt | PASS | 200 |
| 12.31 | Admin Vendors shows the store closed with the reason | PASS | "Closing for the day" |
| 12.32 | Going online clears the pause reason | PASS |  |
| 12.33 | Before a commission rate is set the vendor sees no net earnings (honest null) | PASS | {"deliveredOrders":0,"gross":0,"commissionPercent":null,"commission":null,"netEarnings":null,"settled":0,"pending":0,"balanceDue":null} |
| 12.34 | Admin sets the commission rate | PASS |  |
| 12.35 | Rate is stored where the vendor ledger reads it | PASS | {"id":"financeSettings","value":{"updatedBy":"E2E super admin Tester","commissionPercent":10,"updatedAt":"2026-12-03T11:30:59.366Z"}} |
| 12.36 | A support agent cannot change the commission rate | PASS | Not permitted: Support Executive cannot perform payout.batch. |
| 12.37 | Admin generates settlements from delivered orders (1 vendor, gross 1300, commission 130) | PASS | {"id":"SET-0001","vendorId":"VAPP-7LD8SKcNkNI3PlRzHF0u1MRP8VpS","period":"2026-12-01 to 2026-12-31","gross":1300,"commission":130,"netPayout":1170,"status":"PENDING","batchId":null,"approvedBy":null,"orderIds":["GV-261203-B49709"] |
| 12.38 | Running it again never double-settles | PASS | "Every delivered order in this period is already in a settlement." |
| 12.39 | Vendor sees the settlement as not yet paid while the batch is in progress | PASS | PENDING  |
| 12.40 | Admin confirms the batch | PASS |  |
| 12.41 | Vendor ledger: net 1170, commission 10%, paid 1170, balance 0, settlement RELEASED | PASS | {"deliveredOrders":1,"gross":1300,"commissionPercent":10,"commission":130,"netEarnings":1170,"settled":1170,"pending":0,"balanceDue":0} |
| 12.42 | Vendor earnings by day and week | PASS | {"d":{"key":"2026-12-03","orders":1,"gross":1300,"commission":130,"net":1170},"w":{"key":"2026-11-30","orders":1,"gross":1300,"commission":130,"net":1170}} |
| 12.43 | No full bank or PAN data in the ledger response | PASS |  |
| 12.44 | A suspended vendor cannot upload documents or confirm pickups (read-only) | PASS | 409/403 |

