# ApexAI

ApexAI is a live race engineer for **EA SPORTS F1 25** on PS5 and PC. Run the companion on your Mac, pair the game over UDP, and drive in Time Trial or qualifying. ApexAI follows your car on a circuit map, gives driving cues, and compares your laps to suggest one setup change at a time.

**Want to see how it works without a game connection?** Start the app and open `/features.html?demo`. Three simulated laps show how ApexAI detects a driving pattern and decides whether to recommend a change.

## Quick start

Use Node.js 22.13+ or 24 LTS. From the repository root, run

```sh
npm ci
npm run dev
```

Open the local address printed by Vite. Use that address as the base for the paths below.

| Page | What you can do |
| --- | --- |
| `/features.html?demo` | Watch the setup coach analyze simulated laps. Select **New simulated run** to try another set of inputs. |
| `/online.html` | Browse 27 circuit layouts and preview the engineer panel. This page does not receive telemetry or save laps. |
| `/` | Sign in, pair a device, and use the live dashboard. Choose **Features** to open the live setup comparison in a second tab. |

The demo and circuit preview work without an account. For live driving, keep the original dashboard tab open. The local Node.js process receives UDP packets, so hosting the static build alone won't provide live telemetry.

## Connect F1 25

### 1. Configure sign-in

For email and password sign-in, add a Resend API key and verified sender to `.env.local` in the repository root. Replace both placeholders and restart the companion.

```dotenv
RESEND_API_KEY=your_resend_api_key
APEX_EMAIL_FROM=ApexAI <login@your-verified-domain.example>
```

Keep credentials out of Git. Create an ApexAI account and enter the six-digit code sent to your email. Registration and each password sign-in require a new code.

By default, accounts and lap history use local SQLite storage. For a shared database, see [Neon Postgres setup](docs/apexai.md#neon-postgres). Local and Postgres data stay separate.

### 2. Configure telemetry

Connect the Mac and the device running F1 25 to the same trusted network. On the dashboard, choose **Add device** and select your PS5 or PC. Copy the displayed values into the game's telemetry settings.

| F1 25 setting | Value |
| --- | --- |
| UDP telemetry | On |
| UDP broadcast | Off |
| Destination IP | Mac's Wi-Fi IPv4 address shown on the dashboard |
| UDP port | **Driver port** assigned to this device |
| UDP format | 2025 |
| Send rate | 20 Hz |

### 3. Pair and drive

Start Time Trial or qualifying. Stop the car, leave the game unpaused, and release both pedals. Select **Pair device**, follow the brake prompt, and confirm the detected IP address. Choose **Remember this device** for automatic reconnection.

**No connection established** stays on screen until the companion receives fresh telemetry from the paired device. If the device's IP changes, choose **Forget device** and pair again. This preserves lap history. See [connection troubleshooting](docs/apexai.md#connection) for firewall and network checks.

## What you see on track

- **Pit wall** shows lap and sector timing, speed, gear, RPM, throttle, brake input, and a comparison with your reference lap. The map estimates your position from lap distance. Select **Your car** beside Start / finish to change the marker color.
- **AI Engineer** calls out shift lights, sustained brake and throttle overlap, and minimum corner speed. After a valid reference lap, it can also compare your braking points, throttle pickup, and gear selection.
- **Garage** saves up to eight recent sessions per device. Review lap times, recurring mistakes, engineer calls, and the setup recorded for each run.

| Key | Action |
| --- | --- |
| M | Toggle spoken feedback |
| C | Switch between full and essential feedback |
| R | Repeat an active call |
| G | Open the garage debrief |

## How setup recommendations work

Open **Car setup** on the dashboard or **Features** in a second tab. Both show your detected driving pattern, reference time, and comparison lap gaps.

1. **Set a baseline.** Complete a valid lap with setup data and no telemetry gaps. Your fastest eligible lap becomes the reference. A new best restarts the comparison.
2. **Drive two more valid laps** with the same setup and weather. On both laps, the coach looks for at least 0.100 seconds lost over the full lap and at least 0.100 seconds lost in the same braking zone.
3. **Check the driving inputs.** Late throttle pickup or extra steering corrections under braking can support a differential adjustment. If the evidence is inconsistent, the coach recommends keeping the current setup.
4. **Test one change manually** in the F1 25 garage. Keep fuel, tyres, and weather similar and compare the median of three clean laps before and after the change.

For example, if you repeatedly pick up the throttle more than 10 metres later in a slower zone, ApexAI may suggest testing **65% → 60% on-throttle differential**. Late throttle pickup alone cannot establish wheelspin or explain why you lost time.

The comparison displays seven settings, including wing angles and brake settings. Recommendations currently cover the **on-throttle and off-throttle differentials**. ApexAI never changes the car for you. See [setup rules and limitations](docs/apexai.md#car-setup).

## Ask the engineer

Open **AI Engineer** during a flying lap. Type a question or select **Talk**. Voice input requires browser support for on-device US English recognition. Spoken replies use a local English voice or preloaded audio.

| Question | How ApexAI answers |
| --- | --- |
| “What gear am I in?” | Reads the latest player telemetry in the browser. |
| “Setup advice?” | Reads the same recommendation shown on the dashboard. |
| “Where did I lose time?” | Reviews measured zones from your last completed lap against the reference. |

For optional lap analysis, run Ollama locally with `qwen3:4b-instruct` installed. The model selects from measured observations. If it's unavailable, ApexAI reports the largest measured time loss. Quick questions and setup recommendations work without Ollama. See [driver questions and response timing](docs/apexai.md#driver-questions).

## Development

| Command | Purpose |
| --- | --- |
| `npm test` | Run automated tests, including UDP loopback, pairing, coaching, and setup comparisons. |
| `npm run build` | Build the dashboard, circuit preview, and Features page into `dist/`. |
| `npm run preview` | Serve the production build with the local telemetry receiver. |

The active app lives in [apex/](apex/), with the browser interface in [apex/web/](apex/web/). The earlier Apex Racing simulator remains outside the product build. Automated tests use constructed inputs. Real-world latency and the effect of setup changes still need validation during gameplay.

## Credits

Created by **Syed Ammar Hassan**, Computer Science, University of Central Florida.

Circuit outlines are adapted from Tomislav Bacinger's f1-circuits. Country flags use flag-icons. See [asset credits](apex/web/public/credits.txt).

ApexAI is an independent educational project with no affiliation to Formula One, the FIA, EA, Codemasters, Sony, or any vehicle manufacturer.
