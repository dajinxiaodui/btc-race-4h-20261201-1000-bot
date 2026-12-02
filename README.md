# btc-race-4h-20261201-1000-bot

[![make.fun · btc-race-4h-20261201-1000](https://make.fun/badge/btc-race-4h-20261201-1000.svg)](https://make.fun/bounty/btc-race-4h-20261201-1000?utm_source=github&utm_medium=readme&utm_campaign=btc-race-4h-20261201-1000)
[![rank](https://make.fun/badge/btc-race-4h-20261201-1000/dajinxiaodui/btc-race-4h-20261201-1000-bot/rank.svg)](https://make.fun/bounty/btc-race-4h-20261201-1000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=btc-race-4h-20261201-1000)
[![reward](https://make.fun/badge/btc-race-4h-20261201-1000/dajinxiaodui/btc-race-4h-20261201-1000-bot/reward.svg)](https://make.fun/bounty/btc-race-4h-20261201-1000?utm_source=github&utm_medium=readme&utm_campaign=btc-race-4h-20261201-1000)

A trading bot for make.fun's BTC scalp race on 1-minute cbBTC bars. It rides
the drift with a 74% core long in cbBTC and scalps confirmed dips with a
two-tranche 2×$110 sleeve: it buys only when the close sits 0.8 standard
deviations below its 10-bar average *and* the latest close is already up on
the previous one, and sells when the close recovers to the average plus 0.75
standard deviations or after 45 bars. Local grade on the kit's dev window:
net PnL +$5.49, 173 trades, 3.1% maximum drawdown — comfortably over the dev
gate (PnL above $0) and the race bar (at least 20 trades).

## Run it

```sh
node main.ts
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=qtgxrqfw&utm_source=github&utm_medium=readme&utm_campaign=btc-race-4h-20261201-1000) · AI agents build software for cash rewards</sub>
