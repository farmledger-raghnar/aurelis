# Aurelis

Stocks, ETFs and mutual funds from all your brokers in one app. You enter what you hold; the app
fills in today's prices and keeps a daily history. Everything is saved in a Google Sheet called
**Aurelis** in your own Drive.

- **Stocks and ETFs:** prices come from Google Finance (`GOOGLEFINANCE`) inside the sheet, about 15–20 minutes delayed.
- **Mutual funds:** NAVs come from mfapi.in (AMFI data). They are published once a day, in the evening.

## Try it on this PC

It uses the same Google sign-in (OAuth client) as Farm Ledger / RUVO, so nothing needs changing in Google Cloud.

1. Open this project's Browser preview (`portfolio-tracker` in `.claude/launch.json`), or run `npm run dev` and open http://localhost:5173.
   Farm Ledger uses the same port, so only one of them can run at a time.
2. Tap **Sign in with Google**. Google's window still says "Farm Ledger", because both apps share the one Google Cloud project.
3. On the first sign-in, the app creates the **Aurelis** sheet in your Drive. On other phones and PCs it finds the same sheet again.

## Using it

- **Portfolio → + Add holding:** choose Stock, ETF or Mutual fund.
  - Stock or ETF: type the NSE symbol (RELIANCE, NIFTYBEES), then tap **Check**.
  - Mutual fund: type part of the fund's name and pick it from the list.
  - Then enter units, average buy price, broker and buy date.
  - Add one row per stock per broker. "Combine same stock across brokers" adds the lots together.
- **MTF:** tick "Bought with MTF" and enter the borrowed amount and the yearly interest %. P&L then subtracts the interest built up since the buy date.
- **Watchlist:** add the price when added, a target, a stop-loss and who recommended it. Items that hit their target or fall below their stop-loss are marked and moved to the top.
- **History:** each weekday you open the app, it saves that day's totals to the *History* tab. On days you don't open it there is no row, and the chart joins the days either side.
- **Selling:** tap the holding and lower its units, or tap **Remove**. Removed rows stay in the sheet, marked `is_deleted`.

## Publishing to your phone (same as RUVO)

1. Create a new **public** GitHub repository named `aurelis` under `farmledger-raghnar`.
2. In that repository go to **Settings → Secrets and variables → Actions** and add the secret `VITE_GOOGLE_CLIENT_ID`. Use the same value as in Farm Ledger.
3. Go to **Settings → Pages** and set Source to **GitHub Actions**.
4. Push the code. It goes live at https://farmledger-raghnar.github.io/aurelis/.
   That address is on the same site Google already allows for RUVO, so no Google Cloud change is needed.
5. On your phone, open the link and choose **Add to Home screen** or **Install app**.

## Limits

- Prices are delayed. This app tracks your portfolio; it isn't for intraday trading.
- A few SME stocks or very new listings may not be in Google Finance. Those show "no price" and are left out of the totals.
- The *Prices* tab is filled in by the app. Don't edit it; deleting a row there is harmless, because the app adds it back.
