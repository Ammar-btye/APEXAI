# ApexAI

ApexAI listens to your own F1 25 session and gives feedback while you drive.
The dashboard shows **No connection established** until valid telemetry arrives.
There is no driving game or replay mode in the app.

Open `/online.html` for a separate layout preview. It starts at Albert Park.
Select the circuit name to change the map and flag, or open **AI Engineer**
for the side panel. This page never subscribes to telemetry or saves laps.

## Run on your Mac

Use Node.js 20.19+ or 22.12+. Run `npm install`, then `npm run dev` and open
the printed local address. Keep the tab open during your session.

1. Put the Mac and console or PC on the same trusted local network.
2. Create a local driver profile and choose PS5 or PC. Enter the displayed
   Mac Wi-Fi IPv4 address and driver port in F1 25. Enable UDP telemetry,
   disable broadcast and select format 2025 and 20 Hz.
3. Start Time Trial or qualifying and stop the car with the game unpaused.
   Release both pedals, choose **Pair device**, and complete the brake prompt.
4. Check the detected device IP and confirm it. Leave **Remember this device**
   enabled for automatic reconnection. Press M for local English voice.

Each driver has a separate port and history. If your console's address changes,
use **Forget device** and repeat the check. See [receiver details and limitations](docs/apexai.md).
Run `npm test` for automated checks. `npm run build` followed by `npm run preview`
also starts the local receiver. A static file host cannot receive UDP.

The previous simulator source remains in the repository outside the product build.
Circuit outlines are adapted from Tomislav Bacinger's f1-circuits. Country flags
use flag-icons. See [asset credits](apex/web/public/credits.txt).
