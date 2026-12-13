# SwissProperty private collection

A standalone site (its own Vercel project and its own Supabase project) that shows a private set of
Davos properties on one page. It is not linked from rebooksp. Visitors can only send enquiries:
nothing is booked or paid here.

## What the page does
- **Three tabs**, each switchable on/off for the whole page in admin:
  **Price request** (no prices, "Request price" button), **Price range** (CHF from – to) and **Price** (single price).
  Each link can also be limited to some tabs, so one person gets only "Price request" while another sees prices.
  Prices for a tab a link can't see are never sent to that browser, not even in the data.
- **Reference design**: black and white, Cormorant Garamond headings, Rubik text, "1. Choose size"
  (All, Studio, 1–3 bedrooms), "2. Sort by" with up/down arrows (Serial No., Alphabetical, Walking distance,
  Platz / Dorf, Price), colour-coded status (Available, Prov. reserved, Offered), code before each address,
  confidentiality notice and a "do not forward" warning. Mobile friendly.
- **Each property**: serial No., code, street (switchable), place, bedrooms, bathrooms, walking and car minutes
  to the Congress Centre, lift, parking, status, price for the tab, and a photo slot (filled from admin;
  until then it shows "Photos are in the brochure").
- **Request booking / Request price / Brochure** buttons open the site's own form. Enquiries are saved and emailed
  to `ENQUIRY_EMAIL` with the property, the tab and the price that person saw.
- **Instant switches**: per property, show all / hide all, per tab, and one switch that takes the whole page down.
- **Private links per person.** The first device that opens a link owns it; a forwarded link is refused
  ("this link is private") and counted as a blocked try. Optional: one single open, or also block a different
  internet connection. Links can expire, be switched off, or be reset if the person changes phone.
- **Admin** at `/admin` (password from `ADMIN_PASSWORD`): edit properties (status, prices, photos, brochure link),
  build pages, switch tabs and properties, make and revoke links, read enquiries.

## Setup (once)
1. Create a **new** Supabase project for this site. In its SQL Editor run `supabase/private_collection.sql`,
   then `supabase/seed_davos_2027.sql` (23 properties, positions 1–24 without 04, and one page with all of them).
2. Create a new Vercel project from this repo (framework: Vite).
3. Set the environment variables from `.env.example` in Vercel. The service-role key stays server-side.
4. Open `/admin`, check the page, make a link per person, and copy each link once (it can't be shown again).

## Security
- RLS is on for every table with no policies, and the anon role has no grants: only the server functions
  (service-role key in Vercel env) read or write. The browser never gets a Supabase key.
- Admin uses an HMAC-signed httpOnly cookie, 5 wrong passwords lock that IP for 15 minutes.
- Link tokens are stored as SHA-256 hashes only. Pages send `no-store`, `noindex` and `no-referrer`.

## Limits worth knowing
- Nothing stops a recipient from taking screenshots of an open page.
- Photo links can be opened by anyone who has the exact address.
- Phones on mobile data change IP often, which is why IP blocking is off by default and the lock is per device.
- Resend's `onboarding@resend.dev` sender only delivers to the Resend account's own address. To email the
  Davos request address, verify a sending domain in Resend and set `FROM_EMAIL` to it.

`npm test` checks link, tab, price-hiding, enquiry and admin rules against a mock database.
