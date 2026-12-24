# Store API

A private API that lets Claude run the store: `/api/store` on the live site.

- **Key:** every request needs `Authorization: Bearer <key>`, matching the `STORE_API_KEY` environment
  variable in Vercel (24 characters or more). Without that variable the API answers 503 and does nothing.
- **Help:** `GET /api/store` lists every action and its fields.
- **Look-ups:** `POST {"action": "customers", "q": "duc"}` answers straight away.
- **Changes:** `POST {"action": "payment", "customerId": "...", "cash": 200}` saves nothing. It returns a
  `preview` and a `confirm` code. Show the preview to the owner, and only after they say yes send
  `POST {"confirm": "<code>"}`. A code works once, for 30 minutes, and is refused if the store changed
  since the preview.

If a confirm fails with a 500 or times out, look up whether it was saved before previewing it again.

```bash
curl -s https://phone-store-topaz.vercel.app/api/store -d '{"action":"customers","owing":true}'
```

(In a Claude cloud session the key is added by a network secret, so it does not appear in the command.
`Content-Type` is not required.)

Code: `src/app/api/store/route.ts` and `src/lib/store-api/`. Changes go through the same functions as the
app's own pages (`src/lib/actions/`), so stock, warranties and debt stay in step.
