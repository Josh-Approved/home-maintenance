# Home Upkeep

Reminders for the house stuff you always forget, and every appliance's details in one place. Pick from about 60 common maintenance tasks with sensible schedules, mark one done with a tap, and the next due date sets itself. Keep each appliance's brand, model, and serial number handy, and jump straight to a search for its manual.

No paywall. No ads. No tracking. No accounts.

## What it does

- A starter library of common maintenance tasks (HVAC filter, gutters, water heater, smoke detectors) with editable intervals
- One-tap done with undo; the schedule rolls itself from the day you actually did the work
- A local reminder when a task is due, then a few follow-ups you can change or turn off. No streaks
- An appliance registry: brand, model, serial, purchase year, notes
- Find manual: one tap opens a search for your exact model's documentation
- Export your data as a file and import it, any time. The file isn't encrypted
- Dark mode, large-text support, and translations

## Run

```bash
npm install
npm run ios      # or: npm run android
```

## Privacy

What you save is stored on your phone, and the app never sends it to us. It can also be in your phone's own backup and in files you export, which aren't encrypted. Find manual opens a DuckDuckGo search for the appliance's brand and model (or its name, if you've entered neither) when you tap it. No accounts, no ads, and we don't track what you do.

One thing to know: **version 1.0.5 and earlier check for updates each time they start.** That goes to Expo, which makes the update tool, with a random ID for your copy of the app and, if the last start failed, part of the error message. Later versions don't contact Expo.

[PRIVACY.md](PRIVACY.md) has the rest, including the other companies involved.

## License

MIT, see [LICENSE](LICENSE).

## Feedback

Email [feedback@joshapproved.com](mailto:feedback@joshapproved.com). If this app is useful to you, there's an optional tip jar in the app.
