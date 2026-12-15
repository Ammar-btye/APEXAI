# ApexAI · offline coaching and session history

Run `npm install` and `npm run dev`. Append `/apex/web/` to the local origin.
Start replay runs three scripted Interlagos laps. M requests a local English
browser voice, C toggles feedback intensity, R repeats an unexpired call,
G pauses for the garage summary and S opens it without pausing.
Finish lap processes remaining samples silently. Select numbered map markers
for braking targets. Choose speed, pedal input, gear, line or time delta and
move the pointer over the chart to compare nearby samples. Expand laps in
the garage for individual calls and input differences. Restart starts another
run and keeps saved sessions in this browser.
The simulator remains at the root.

## Repository decision

Reviewed the local Ammar-btye/F1-Sim checkout at 1dd18d9. Reuse Vite, Node tests,
the Manrope font and src/circuit.js with its licensed Interlagos spline. Keep the
race server, livery editor, multiplayer controls and physics isolated. Their
state and timing assumptions belong to the game. src/telemetry.js integrates
OpenF1 speed data and cannot establish F1 25 pedal targets. No solver, training
pipeline or second runtime is needed to test this boundary.

## Modules and data contract

## Live-session authority

When the PS5 bridge is available, the live F1 25 session becomes the source of
truth for the driver, circuit, conditions, inputs, lap times and reference
history. The companion app will persist those laps with `source: "live"` and
will never replace them with synthetic fixture values. Synthetic sessions are
used only when no live session is connected, for offline development and
automated tests. Live reference selection will compare the driver's own
completed laps first, subject to matching circuit, setup and conditions. Any
missing or rejected packet remains unknown rather than being filled from a
fixture.

- apex/scenario.js generates deterministic 50 ms samples. Five windows exercise
  the algorithm, with synthetic targets and independent scripted speed penalties.
- apex/replay.js reads newline-delimited JSON through replay(text, new Engineer(zones)).
  Use one session per recording. Each lap ends with an explicit result such as
  `{"type":"finish","lap":1,"ms":82000}`. Discard the engine if parsing fails.
- apex/engine.js consumes samples via ingest and elapsed lap milliseconds via
  finish. One engine owns one session, circuit and zone configuration. Session
  is a nonempty string, lap is a positive integer, ms is elapsed lap time,
  distance is forward metres from the line, speedKph is nonnegative, brake and
  throttle are 0–1 input fractions, gear is -1 through 8, offset is signed
  lateral error in metres and valid is boolean. Brake input conveys no pressure.
  The adapter must handle flashbacks and missing data before calling ingest.
  Incomplete zone windows are left ungraded. Positive offset means right.
- apex/reference.js chooses the fastest valid candidate faster than a valid
  baseline with matching source, circuit, setup and conditions. Markers use
  observed pedal transitions and the first sample at or beyond each apex.
  The demo prepares two separate synthetic trials before the three replay laps.
  Spoken markers are absolute metres from the start. The engine focuses on
  one previous error and retires the cue after a miss or less than 50 ms
  improvement. This heuristic resets on each new run. Positive zone delta
  means slower over the interval from 150 m before the apex to zone exit.
- apex/session.js interpolates three equal-distance synthetic sectors. Each
  lap retains generated calls, zone assessments and compact trace rows
  [elapsed ms, distance cm, hundredths of km/h, brake fraction, throttle
  fraction, gear, lateral offset cm]. Calls include silent processing. Matching
  a cue describes a target match, regardless of whether audio played.
- apex/history.js upserts the latest eight runs in localStorage under
  apexai.sessions.v1. Failed writes preserve prior data and display a warning.
  History is scoped to this browser and origin. Profile metrics count sampled
  zones on valid laps matching source, circuit, conditions and setup. Replaying
  identical fixtures repeats the same observations. The profile represents
  one simulated driver. Consistency is population SD across valid laps.
- apex/voice.js estimates speech deadlines and preempts by priority.
  apex/web renders the fixture, an approximate distance-aligned delta and
  session totals. Browser timer delays can slow playback.
- apex/udp.js is a separate diagnostic. It cannot supply lap or circuit context
  on its own. Never fill those fields from the fixture.

## Console smoke test

On a trusted shared LAN run `node apex/udp.js`. Identify the Mac Wi-Fi address
among printed candidates in Network settings. Allow incoming Node traffic if
prompted. In F1 25 enable UDP, disable broadcast, target that IPv4 address,
port 20777, 2025 format and 20 Hz. Start Time Trial. Check the displayed
player, gear, speed and pedal changes against the game. Disable transmission
for several seconds, then resume and check recovery. Stop with Ctrl-C.
If silent, check guest isolation, firewall and destination address.

[EA Data Output from F1 25 v3](https://forums.ea.com/t5/s/tghpe58374/attachments/tghpe58374/f1-games-game-info-hub-en/61/4/Data%20Output%20from%20F1%2025%20v3.pdf)
is the layout reference. Only 1352-byte car telemetry packets (ID 6, version 1)
are accepted. The 29-byte header selects a 60-byte player record. The receiver
listens on all IPv4 interfaces and assumes one sender. It drops non-increasing
overall frames within a session. Counts describe received samples per interval.
Frame gaps alone cannot establish packet loss.

## Evidence and next milestones

On Node 24.21.0, npm test passed 32/32 including 19 ApexAI tests. npm run build
passed and the local route returned HTML. Tests cover synthetic packed bytes,
real UDP loopback with duplicate, timeout and recovery, replay parity, invalid
samples and laps, braking and throttle timing, gear, apex, repeated deviations,
a clean lap, upcoming-call priority and a mock speech interface. Tests also
exercise reference rejection, cue retirement, save failures, session recall,
fast-forward parity and the dashboard via LinkeDOM with mocked canvas drawing.
The simulator test waits for both ends of a WebSocket to close before probing
for room deletion. The separate multiplayer rerun passed 2/2. Browser rendering,
audible timing, physical PS5, Wi-Fi stability and latency remain unverified.

1. Validate real recorded input against this contract, test voice on macOS,
   and gate corrections on measured recovery time. The current timing budget
   estimates time to apex only. Confirm real sector boundaries and instrument
   actual speech delivery before evaluating compliance.
2. Add a local bridge and join session, motion and lap packets by session,
   player and frame. Validate against console captures and reject stale or
   missing channels. Align the track origin before drawing game positions.
   Measure sustained rate, gaps and processing latency against 20 Hz and 100 ms.
3. Compare repeated baseline and coached runs with matched conditions, track
   compliance and uncertainty, then combine repeatable winners. The fixture
   cannot demonstrate any causal effect on driving.

Independent project with no affiliation to Formula One, FIA, EA, Codemasters or Sony.
