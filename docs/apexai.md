# ApexAI live companion

## Accounts

The dashboard requires an ApexAI account. Create one with a driver name, email
and a password of 12–128 characters. Use an independent password for ApexAI.
The local companion uses Better Auth. Email identifies your account.
The current build does not send verification or password reset emails.
No PlayStation credentials are used.
Sign out to end the session and close its receiver streams. The separate
online preview remains public and contains no account data.

### Email verification requirements

**Status — planned for email and password registration.** Before opening
the dashboard, a new driver must confirm access to the inbox they entered.
The public preview remains available without an account.

1. **Check the address.** Trim surrounding spaces and validate the email
   format in the form and on the server. Reject blank or malformed addresses
   before creating an account or sending mail. Show “Enter a valid email
   address, such as driver@example.com.” Keep the other fields intact.
2. **Send a code.** When the driver selects **Create account** and all fields
   pass validation, save the account as pending with `emailVerified = false`.
   Email a random six-digit code to that address with the subject “Your
   ApexAI verification code”. Include the expiry time and instructions to
   ignore the message if the recipient did not request it.
3. **Verify on the same page.** Replace the registration fields with a
   **Verify your email** step. Show the destination address, a labeled
   **6-digit code** field and a **Verify email** button. Accept typing,
   pasting and one-time-code autofill. Preserve leading zeros. Offer
   **Resend code** and **Change email** without leaving the page.
4. **Unlock the account.** The server must match the code to the pending
   account, email address and verification purpose. On success, consume the
   code once and set `apexai."user"."emailVerified"` to true before issuing
   a session. Open the dashboard with “No connection established” until
   paired telemetry arrives. Verified drivers can sign in normally thereafter.

#### Recovery and abuse prevention

- A code expires after 10 minutes or five incorrect attempts. Show a clear
  error and let the driver retry or request a new code. Reject expired,
  replaced and previously used codes.
- Allow a resend after 60 seconds. Show the remaining wait and enforce it on
  the server. Limit requests per address and source. Resending or changing
  the address invalidates the previous code. Validate the new address again.
- If the email service rejects the send, keep the account pending and show
  “We couldn’t send your code. Check the email address and try again.”
  Never display the code in the app, return it in an API response or log it.
  Store only a protected digest of the code on the server.
- After a refresh or interrupted registration, signing in with valid
  credentials for a pending account must resume verification. Block access
  to private profiles, pairing, telemetry and history until verification
  succeeds. A repeat registration must never overwrite an existing account
  or expose whether the address is registered.

#### Acceptance checks

| Test | Expected result |
| --- | --- |
| Submit an invalid address directly to the API | No account or email is created. |
| Register with a test inbox | A code arrives and the same page prompts for it. Private routes remain blocked. |
| Try a wrong, expired, superseded or different account’s code | The account stays pending and no session is issued. |
| Correct a mistyped address | Only the code sent to the corrected address works. |
| Enter the latest valid code, then replay it | The first submission verifies the account. The replay fails. |
| Sign out and sign back in | The verified driver can access their own dashboard without another code. |

Implementation reference — [Better Auth email OTP](https://www.better-auth.com/docs/plugins/email-otp).

## Neon Postgres

Run these commands from the repository root to configure a fresh checkout.
The target is the production branch. Check the plan before deploying changes.

```sh
npx neon@latest init -y --org-id org-young-dawn-35058671 --project-id restless-field-20002227 --branch production --services postgres
npx neon@latest config plan
npx neon@latest deploy
npm run db:migrate -- --dry-run
npm run db:migrate
```

The CLI writes the connection strings to `.env.local` or an existing `.env`.
The Node companion uses the pooled `DATABASE_URL` for requests. Migrations
use `DATABASE_URL_UNPOOLED` for a single transaction. Both commands that run
the companion (`npm run dev` and `npm run preview`) read the root env files.
Restart after changing branches or credentials. Keep credentials out of Git,
browser code and all `VITE_` variables. The companion generates a signing
secret in `.runtime/auth.secret` unless you supply `BETTER_AUTH_SECRET`.

The `apexai` schema holds Better Auth records, device profiles, preferences
and up to eight session summaries per profile. Each Mac keeps the receiver
ports and remembered console IPs in `.runtime/pairings.json`. Pair again on
a new Mac. The server checks account ownership before opening a device,
reading laps or writing a session.

Without `DATABASE_URL`, the companion uses `.runtime/accounts.sqlite`.
The two stores are independent. Existing local data is never uploaded
automatically. A failed Postgres connection does not switch to SQLite.

### Verify a Neon deployment

Run `npm run build`, then `npm run preview -- --port 4185 --strictPort`.
In a second terminal run `npm run db:check` against that preview. This explicit
integration check creates temporary accounts, writes a sample lap, checks the
database and sign-in flow, verifies account isolation, and removes its test
accounts. Run it with the same environment as the preview. The regular
`npm test` suite uses temporary local databases.

### Optional social sign-in

Supply provider credentials as server environment variables before starting
the companion. Keep them out of the repository and VITE-prefixed variables.
Only configured providers are displayed. Automatic account linking is disabled.

- For [Google](https://www.better-auth.com/docs/authentication/google), set
  `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. Register the exact callback
  URL for the local origin, such as `http://127.0.0.1:5174/api/auth/callback/google`.
- For [Apple](https://www.better-auth.com/docs/authentication/apple), set
  `APPLE_CLIENT_ID` to the Services ID and `APPLE_CLIENT_SECRET` to the signed
  client secret JWT. Renew it before expiry. Apple requires a registered HTTPS
  domain. Set `APEX_ORIGIN` to that HTTPS origin and register its
  `/api/auth/callback/apple` path. Use a trusted local TLS proxy that preserves
  the host header and forwards to the loopback companion. Keep the receiver
  and development server private. Apple sign-in stays hidden on HTTP.

## Connection

Use `npm run dev` or `npm run preview` after a build. Open the printed local
URL on the computer receiving telemetry. The old /apex/web/ URL redirects there.
Sign in and select or add a device on the waiting screen. The server assigns a
dedicated port in the range 30000–48999 per local profile. Each profile can
use one receiver tab at a time. The separate diagnostic `node apex/udp.js`
uses 20777 and is independent of the live app.

Enable UDP in F1 25 on PS5 or PC. Select format 2025, unicast to the Mac's
Wi-Fi IPv4 address, the assigned driver port and 20 Hz. If multiple addresses appear, use
the one matching the Mac's Wi-Fi settings. Check local firewall permissions
and Wi-Fi client isolation if the waiting screen persists.

## Pairing and privacy

In an unpaused session with the car stationary and both pedals released,
choose **Pair device**. Complete the requested three to five presses within
60 seconds. Press past 60% and release below 10% each time. Keep the car
stopped and throttle released until you confirm the device's address.
Address confirmation requires a fresh matching feed. Multiple matching
senders invalidate the check. No samples reach coaching or history during
verification. The device type is a user-selected label.

With **Remember this device** enabled, the local server stores the port
and sender IP under a digest of the server's device key in
`.runtime/pairings.json`. Otherwise the binding lasts for the current
receiver connection. A signal timeout never removes the sender filter.
Use **Forget device** before changing networks or when the console address
changes. This clears the address and preserves lap history. If a port is
occupied, assigning another requires updating F1 25 and repeating pairing.

Use a trusted LAN. The pairing helps prevent accidental mix-ups. UDP does
not prove console identity. Another device with the same address and port
could be mistaken for the paired console after address reassignment. Anyone
with access to your signed-in browser can use your saved devices. Sign out
on shared computers and protect the operating system account.

A browser connection alone leaves the dashboard on **No connection established**.
The bridge in apex/bridge.js validates the packed
[EA F1 25 v3 format](https://forums.ea.com/t5/s/tghpe58374/attachments/tghpe58374/f1-games-game-info-hub-en/61/4/Data%20Output%20from%20F1%2025%20v3.pdf).
It needs a recent session packet (1) and matches player lap data (2) with
controls (6) by sender, session, player and overall frame. It also fingerprints
the player's setup (5) for comparisons. Brake values measure pedal input.
The dashboard receives server-sent events over local HTTP. Two seconds without
a fresh matched sample closes the live view and cancels speech. The receiver
keeps listening. Interrupted laps cannot become a reference from partial data.

## Feedback while driving

The live page selects its circuit using the track ID from the session packet.
The 2D schematic uses a local outline and estimates car position from the
fraction of lap distance covered. Layouts and start positions may differ
from the game. Unknown track IDs display a map-unavailable message.
The separate `/online.html` page offers manual circuit selection for design
review. Its timing fields stay empty and its engineer panel explains the view.

Time Trial and qualifying support in-lap feedback. The first lap can trigger
shift-light and pedal-overlap cues and a minimum speed and gear report when
power returns after braking. Minimum speed is in km/h. M toggles a local English
voice if installed, C changes intensity and R repeats an active call. G or S
opens the debrief while reception continues. Pit, garage, pause and spectator
states suppress coaching. Voice is opt-in and the browser must remain running.

apex/live.js takes the fastest complete, valid player lap seen during the
current run with matching session, player, track, mode, formula, weather category
and setup fingerprint. The game supplies the lap time at rollover. A lap with
an observed gap over 250 ms cannot become a reference. Unknown setup leaves
first-pass feedback available. Changes to context start a new run.

The app estimates braking zones from pedal transitions and speed drops of
at least 25 km/h. It uses minimum speed as a corner proxy. Braking calls use
metres from the start line. The live chart estimates time differences by
distance. The app has no measured racing line, tyre model or validated
optimal targets. Comparing times alone cannot attribute gains to coaching.

The garage displays up to eight recent live sessions per saved device.
History is for review. New game sessions establish their own reference.
Storage quota failures are displayed. Fixture generators and replay tools
are isolated from the dashboard and serve development tests only.

## Verification

Tests exercise the binary decoder, UDP loopback through the local HTTP
stream, dashboard gating, timeout, recovery, first-pass cues, invalid laps,
reference learning and garage history. They use constructed inputs. Hardware
compatibility, actual game packet timing, audible speech and on-track outcomes
still require a physical console or PC session. Other games require their own
telemetry adapter.

Independent project with no affiliation to Formula One, FIA, EA, Codemasters or Sony.
