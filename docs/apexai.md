# ApexAI live companion

## Connection

Use `npm run dev` or `npm run preview` after a build. Open the printed local
URL on the computer receiving telemetry. The old /apex/web/ URL redirects there.
Select or create a driver on the waiting screen. The server assigns a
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
and sender IP under a digest of the browser's profile key in
`.runtime/pairings.json`. Otherwise the binding lasts for the current
receiver connection. A signal timeout never removes the sender filter.
Use **Forget device** before changing networks or when the console address
changes. This clears the address and preserves lap history. If a port is
occupied, assigning another requires updating F1 25 and repeating pairing.

Use a trusted LAN. The pairing helps prevent accidental mix-ups. UDP does
not prove console identity. Another device with the same address and port
could be mistaken for the paired console after address reassignment. Profiles
are local browser preferences. Anyone using that browser profile can select
a saved driver. Use separate browser or OS accounts for private access.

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

The garage displays up to eight recent sessions per local driver, filtered to
live data. Keep using the same browser and local dashboard URL. Older sessions
without a driver ID stay separate and are never assigned automatically.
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
