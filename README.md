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
  to the Congress Centre, lift, parking, status, price for the tab, and the brochure: a cover image that opens the
  property's pages full width, with a Back bar and Request booking (until pages are uploaded the card says
  "Photos are in the brochure").
- **Request booking / Request price / Brochure** buttons open the site's own form. Enquiries are saved and emailed
  to `ENQUIRY_EMAIL` with the property, the tab and the price that person saw.
- **Instant switches**: per property, show all / hide all, per tab, and one switch that takes the whole page down.
- **Private links per person.** The first device that opens a link owns it; a forwarded link is refused
  ("this link is private") and counted as a blocked try. Optional: one single open, or also block a different
  internet connection. Links can expire, be switched off, or be reset if the person changes phone.
- **Admin** at `/admin` (password from `ADMIN_PASSWORD`): edit properties (status, prices, brochure link), upload
  brochure pages and photos per property (several at once), reorder and delete them,
  build pages, switch tabs and properties, make and revoke links, read enquiries.

## Setup (once)
1. Create a **new** Supabase project for this site. In its SQL Editor run `supabase/private_collection.sql`,
   then `supabase/seed_davos_2027.sql` (23 properties, positions 1–24 without 04, and one page with all of them),
   then `supabase/storage.sql` (the private `pc-images` bucket for brochure pages and photos).
2. Create a new Vercel project from this repo (framework: Vite).
3. Set the environment variables from `.env.example` in Vercel. The service-role key stays server-side.
4. Open `/admin`, check the page, make a link per person, and copy each link once (it can't be shown again).

## Security
- RLS is on for every table with no policies, and the anon role has no grants: only the server functions
  (service-role key in Vercel env) read or write. The browser never gets a Supabase key.
- Admin uses an HMAC-signed httpOnly cookie, 5 wrong passwords lock that IP for 15 minutes.
- Brochure pages and photos are in a private Storage bucket with no policies. The server makes one-time upload
  links for the signed-in admin and read links that expire after an hour, only for someone with a valid link.
- Link tokens are stored as SHA-256 hashes only. Pages send `no-store`, `noindex` and `no-referrer`.

## Limits worth knowing
- Nothing stops a recipient from taking screenshots of an open page.
- A photo's read link works for anyone who has that exact address until it expires (one hour).
- Phones on mobile data change IP often, which is why IP blocking is off by default and the lock is per device.
- Enquiry email, two ways (Gmail is used when both are set):
  - **Gmail, no domain needed:** set `GMAIL_USER` (the full Gmail address) and `GMAIL_APP_PASSWORD`, a Google
    app password made in that same account (Google account > Security > 2-Step Verification on > App passwords).
    The mail goes from that Gmail to `ENQUIRY_EMAIL`, so it can be the same address. Gmail allows about 500
    emails a day from a normal account, far above what this page sends.
  - **Resend:** its `onboarding@resend.dev` sender only delivers to the Resend account's own address, so verify a
    sending domain and set `FROM_EMAIL` to it.

`npm test` checks link, tab, price-hiding, enquiry and admin rules against a mock database.
