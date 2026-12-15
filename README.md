# ApexAI

ApexAI listens to your own F1 25 session and gives feedback while you drive.
The dashboard shows **No connection established** until valid telemetry arrives.
There is no driving game or replay mode in the app.

## Run on your Mac

Use Node.js 20.19+ or 22.12+. Run `npm install`, then `npm run dev` and open
the printed local address. Keep the tab open during your session.

1. Put the Mac and console or PC on the same trusted local network.
2. In F1 25 enable UDP telemetry, disable broadcast and select the 2025 format.
   Enter the Mac's Wi-Fi IPv4 address from the waiting screen, port 20777 and 20 Hz.
3. Start Time Trial or qualifying. Press M on the connected page for local English voice.

The connection starts automatically. See [receiver details and limitations](docs/apexai.md).
Run `npm test` for automated checks. `npm run build` followed by `npm run preview`
also starts the local receiver. A static file host cannot receive UDP.

The previous simulator source remains in the repository outside the product build.
Circuit outlines in the legacy source are credited to Tomislav Bacinger / f1-circuits,
MIT license. See [license](licenses/f1-circuits.txt).
