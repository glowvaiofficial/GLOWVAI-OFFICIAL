# Rule for liveTrips

Add inside `match /databases/{database}/documents { ... }` of the live Firestore rules. It opens one document to one person and changes no other rule.

```
match /liveTrips/{orderId} {
  allow get: if request.auth != null && resource != null && resource.data.uid == request.auth.uid;
  allow list, write: if false;
}
```

The server writes with the Admin SDK, which rules do not limit. Compare with the live rules before publishing: `allow write` for `/{document=**}` must not exist.
