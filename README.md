# Christmas Friend Picker 🎄

A local-network Secret Christmas Friend game. The organizer (Shiyas) manages the player list; each participant selects their own name and gets exactly one randomly assigned Christmas friend.

## How the draw works

- The admin adds all participants before the game begins.
- On the first pick, the server creates a complete random assignment for everyone.
- The assignment is a derangement: nobody gets their own name, and nobody is assigned to more than one person.
- Each participant can claim their result once.
- Players see only their own result. The admin dashboard shows every pair.
- The participant list is locked after the first pick. Reset the game to edit the list or run another draw.

## Run on Windows

1. Install Python 3.10 or newer.
2. Open this repository folder in VS Code.
3. Create and activate a virtual environment:

   ```powershell
   py -m venv .venv
   .venv\Scripts\Activate.ps1
   ```

4. Install dependencies:

   ```powershell
   python -m pip install -r requirements.txt
   ```

5. Copy `.env.example` to `.env`. Set a private admin password and a long random secret key. Do not commit `.env`.

   Generate a secret key with:

   ```powershell
   python -c "import secrets; print(secrets.token_hex(32))"
   ```

6. Start the local server:

   ```powershell
   python app.py
   ```

7. On the host computer, open **http://127.0.0.1:5000**.
8. On other devices connected to the same Wi-Fi, open **http://YOUR-COMPUTER-LAN-IP:5000**. Find the host IP with `ipconfig` (IPv4 Address). Allow Python through Windows Firewall on private networks if prompted.

The server listens on `0.0.0.0` so other devices on the same LAN can connect. Keep the computer awake and the server terminal running throughout the game.

## Admin

Open **/admin/login** and sign in using the password from `.env`. The admin can add/remove participants before the first draw, view all assignments and reset the game.

## Important limitation

The player page uses a name selector, not personal identity verification. Anyone on the local network who knows another participant's name could select it before that person does. This is suitable for a casual trusted group. If you need to prevent impersonation, add a private per-player PIN in a future version.

## Data storage

Game data is stored in `instance/christmas_friend.sqlite3` on the host computer. It is excluded from Git.
