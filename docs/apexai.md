# ApexAI live companion

## Accounts

The dashboard requires an ApexAI account. Create one with a driver name, email
and a password of 12–128 characters. Use an independent password for ApexAI.
The local companion uses Better Auth. Email identifies your account.
Registration and each password sign-in require a temporary email code.
No PlayStation credentials are used.
Sign out to end the session and close its receiver streams. The separate
online preview remains public and contains no account data.

### Email verification

Configure a Resend API key and an approved sender in the root `.env.local`,
then restart the companion. Keep both variables server-side.

```dotenv
RESEND_API_KEY=your_private_key
APEX_EMAIL_FROM=ApexAI <login@your-verified-domain.example>
```

The server checks the email format and password before sending a six-digit
code. Enter it on the same page within 10 minutes. After five failed attempts
request another code. Resends have a 60-second cooldown and replace the old
code. Changing the address cancels the challenge. Only a keyed digest lives
in companion memory. A restart discards codes, so sign in again to resume.
If delivery fails, no session is issued. Pending accounts can sign in with
their original credentials once mail delivery is working.

In Neon, `apexai.accounts` stores the driver name, email and Better Auth
password hash for password credentials. Its `userId` references the existing
user identity shared by profiles, preferences and sign-in sessions. Postgres
triggers keep the name and email synchronized. Passwords cannot be retrieved.
Social sign-in uses the provider's own authentication flow.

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

Run `npm run db:check` after migration. It starts a temporary loopback
companion with a simulated inbox, creates temporary accounts, verifies
password sign-in, driver isolation and lap history, then removes the test
accounts. It does not test external delivery. The regular `npm test` suite
uses temporary local databases.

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

## Car setup

Choose **Features** from the signed-in dashboard to open a live setup comparison
in a second tab. Leave the dashboard open to receive telemetry. The Features tab
uses the same session and clears its data on disconnect. Opening the URL directly
shows connection instructions. You can also open **Car setup** beside Garage
during Time Trial or qualifying. The live
dashboard and the engineer's “Setup advice” answer share the same report.
Garage → **Car setup for this run** shows the decoded front and rear wings,
both differentials, brake pressure, front brake bias and engine braking.
These values are stored with the run when the player setup packet is available.
Older runs with only a fingerprint cannot show the settings.

1. Complete a valid reference lap, then two valid comparison laps on the same
   setup in the same weather. Laps with telemetry gaps are excluded. A new best
   changes the reference, so collect two comparisons against that best.
2. The coach checks for at least 100 ms lost over each full lap and in the same measured zone on both
   comparison laps. If you picked up throttle more than 10 m later both times,
   it can suggest trying five percentage points less on-throttle differential.
   Two or more additional steering reversals under braking on both laps can
   instead suggest five points more off-throttle differential.
3. Test a single change manually in F1 25. Keep tyres, fuel and weather similar.
   Compare the median of three clean laps before and after. Changing setup
   starts a new run. Your previous run remains available in the garage.

These are experiments based on timing and driver inputs. The app cannot
infer wheelspin or the cause of a time loss from these signals alone. It
never sends settings to the game.

## Driver questions

Open **AI Engineer** during a paired flying lap. Press M to enable spoken
replies with a local English voice. Select **Talk** for a single question,
or type and press **Ask**. The microphone requires a browser that supports
on-device US English recognition. If offered, install the language pack
before driving. The app does not switch to cloud recognition.

- A small nearest-example classifier runs in the browser. Speed, gear, RPM,
  pedals, lap, sector and lap times use current session data. A sample older
  than 500 ms is unavailable. Radio checks, gears and sectors have preloaded
  audio. Other responses use local speech synthesis.
- Ask “Where did I lose time?” after completing a valid reference and a
  comparison lap. The companion sends the question and up to six measured
  observations to Qwen via Ollama on 127.0.0.1:11434. It only accepts a
  selection from those observations. To enable ranking, run Ollama with
  `qwen3:4b-instruct` installed. If unavailable, busy or timed out, the
  dashboard shows the slowest relative zone from that set.
- The timing display starts at the browser's speech-end event, final transcript
  if speech-end was unavailable, or manual submission. Playback start is a
  browser event. Actual microphone-to-speaker latency requires a device test.
  A 200 ms goal applies to quick calls only.

## Verification

Tests exercise the binary decoder, UDP loopback through the local HTTP
stream, dashboard gating, timeout, recovery, first-pass cues, invalid laps,
reference learning and garage history. They use constructed inputs. Hardware
compatibility, actual game packet timing, audible speech and on-track outcomes
still require a physical console or PC session. Other games require their own
telemetry adapter.

Independent project with no affiliation to Formula One, FIA, EA, Codemasters or Sony.
