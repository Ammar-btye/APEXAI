# ApexAI live companion

## Connection

Use `npm run dev` or `npm run preview` after a build. Open the printed local
URL on the computer receiving telemetry. The old /apex/web/ URL redirects there.
The local server opens UDP 20777 while the dashboard is subscribed. Do not
run the standalone diagnostic (`node apex/udp.js`) at the same time.

Enable UDP in F1 25 on PS5 or PC. Select format 2025, unicast to the Mac's
Wi-Fi IPv4 address, port 20777 and 20 Hz. If multiple addresses appear, use
the one matching the Mac's Wi-Fi settings. Check local firewall permissions
and Wi-Fi client isolation if the waiting screen persists. Use a trusted LAN
with one game sending telemetry. The receiver cannot authenticate UDP senders.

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

The garage displays up to eight recent locally stored sessions, filtered to
live data. The current browser profile is assumed to represent one driver.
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
