# Shark Score: PH3020 pitch night

Phone app for the PH3020 Shark Tank pitch night (Hawaiʻi Pacific University).

- **index.html**: students (Sharks) sign in with their HPU username, score each pitch 1–7 on five criteria, and submit a ranked top 5 after the last pitch.
- **console.html**: the instructor console (passcode). Runs the lineup and timer, shows who has scored, and keeps private notes.
- **timer.html**: the speaker timer for the iPad facing the presenter. Its link carries a secret key; get it from the console (Timer and student links).

## Privacy

This repo is public, so it holds no student names, usernames, or scores. Headshots are published only as an encrypted file (`data/photos.enc.json`); the key is released by the backend after a valid sign-in. Scores, top 5 picks, and sign-ins go only to the instructor's private Google Sheet. Favorites and notes stay on each student's phone. The app stops accepting sign-ins and scores at 9:00 PM HST on December 8, 2026.

## Backend

A Google Apps Script web app bound to a private Google Sheet. Its script (with the roster and keys) is kept out of this repo. `config.js` holds only the web app's `/exec` URL. Never put the console passcode there.

To update the backend after editing the script: Deploy → Manage deployments → Edit → Version: New version → Deploy. The `/exec` URL stays the same.
