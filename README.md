# ApexAI

ApexAI listens to your own F1 25 session and gives feedback while you drive.
After sign-in the dashboard shows **No connection established** until paired telemetry arrives.
There is no driving game or replay mode in the app.

Open `/online.html` for a separate layout preview. It starts at Albert Park.
Select the circuit name to change the map and flag, or open **AI Engineer**
for the side panel. This page never subscribes to telemetry or saves laps.

## Run on your Mac

Use Node.js 22.13+ or 24 LTS. Run `npm install`. For Neon Postgres, follow the
[database setup](docs/apexai.md#neon-postgres) before the first start.
Configure [email delivery](docs/apexai.md#email-verification) for verification codes.
Run `npm run dev` and open the printed local address. Keep the tab open
during your session. Without `DATABASE_URL`, accounts use a separate SQLite file.

1. Create an ApexAI account with a driver name, email and password.
   Enter the six-digit email code when registering and each time you sign in.
   Sign out before sharing the computer. Put both devices on the same trusted network.
2. Add a PS5 or PC to your account. Enter the displayed
   Mac Wi-Fi IPv4 address and driver port in F1 25. Enable UDP telemetry,
   disable broadcast and select format 2025 and 20 Hz.
3. Start Time Trial or qualifying and stop the car with the game unpaused.
   Release both pedals, choose **Pair device**, and complete the brake prompt.
4. Check the detected device IP and confirm it. Leave **Remember this device**
   enabled for automatic reconnection. Press M for local English voice.

Each saved device has a separate port and history. If your console's address changes,
use **Forget device** and repeat the check. See [receiver details and limitations](docs/apexai.md).
Run `npm test` for automated checks. `npm run build` followed by `npm run preview`
also starts the local receiver. A static file host cannot receive UDP.

## Project history

ApexAI grew out of Apex Racing, a browser-based racing simulator prototype
with Formula One, GT3 and NASCAR-inspired cars. The simulator source remains
outside the current product build. To read the original simulator design and
roadmap, run `git show 13534da:README.md`.

## Credits

Circuit outlines are adapted from Tomislav Bacinger's f1-circuits. Country flags
use flag-icons. See [asset credits](apex/web/public/credits.txt).

## Author

**Syed Ammar Hassan**

Computer Science — University of Central Florida

## Disclaimer

ApexAI is an independent educational software engineering project and is not affiliated with Formula One, NASCAR, FIA or any vehicle manufacturer. Third-party vehicle models, branding and circuit assets must be appropriately licensed.
