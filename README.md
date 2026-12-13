# SwissProperty private collection

A separate site (its own Vercel project) that shows one hand-picked set of properties on a single page.
Visitors can only send an enquiry. Nothing is booked or paid here, and it is not linked from rebooksp.

## What it does
- **One page per collection**, at `/v/<link>`. Each property: photos, bedrooms, bathrooms, guests, lift, parking, size, Congress distance, highlights.
- **Two price styles** per collection: hidden with a "Request price" button, or a price range you type per property.
- **Request booking / Request price** opens the same form design as the main site. Enquiries are saved and emailed to `ENQUIRY_EMAIL`.
- **Instant on/off** per property, plus a switch that takes the whole page down. Street address and vendor are never shown.
- **Private links per person.** The first device that opens a link owns it; any other device gets "this link is private". Optional strict modes: also block a different internet connection, or allow one single open (a reload is refused). Links can expire, be switched off, or be reset if the person changes phone. The admin page shows opens and blocked tries.
- **Admin** at `/admin` (password from `ADMIN_PASSWORD`): make collections, paste property codes (EW-01, EW-02 ...), switch properties, set price ranges, override lift and parking, make and revoke links, read enquiries.

## Setup (once)
1. In Supabase SQL Editor run `supabase/private_collection.sql`. It only adds new `pc_` tables (RLS on, no policies) and changes nothing that exists.
2. Create a new GitHub repo with this folder, and a new Vercel project from it (framework: Vite).
3. Set the environment variables from `.env.example` in Vercel.
4. Open `/admin`, create a collection, paste the property codes, make a link per person.

## Limits worth knowing
- Nothing stops a recipient from taking screenshots of an open page.
- Photos load from Cloudinary; a photo's own address can be opened by anyone who has it.
- Phones on mobile data change IP often, which is why IP blocking is off by default and the lock is per device.

`node test/link-rules.test.mjs` checks the link rules against a mock database.
