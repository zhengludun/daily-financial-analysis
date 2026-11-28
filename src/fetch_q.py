#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""拉 32 币现货行情：Binance 优先，Gate 补。输出 /tmp/q32.json
字段: {SYM: {"p": 最新价 float, "ch": 24h涨跌幅 float, "src": 来源}}"""
import json, urllib.request, sys, time

COINS = ["BTC","ETH","SOL","ZEC","DOGE","HYPE","ARB","BICO","RE","JUP","AAVE","ENA",
         "AVAX","LINK","NEAR","SUI","INJ","WLD","STRK","OP","UNI","LDO","CRV","TIA",
         "SEI","APT","RENDER","TAO","PEPE","OKB","BEAT","SLX"]

def get(url, timeout=15):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read().decode())

bin_map, gate_map = {}, {}
try:
    for x in get("https://data-api.binance.vision/api/v3/ticker/24hr"):
        bin_map[x["symbol"]] = x
except Exception as e:
    print("binance 批量失败:", e, file=sys.stderr)
try:
    for x in get("https://api.gateio.ws/api/v4/spot/tickers"):
        gate_map[x["currency_pair"]] = x
except Exception as e:
    print("gate 批量失败:", e, file=sys.stderr)

out, missing = {}, []
for s in COINS:
    b = bin_map.get(s + "USDT")
    if b:
        out[s] = {"p": float(b["lastPrice"]), "ch": float(b["priceChangePercent"]), "src": "binance"}
        continue
    g = gate_map.get(s + "_USDT")
    if g:
        out[s] = {"p": float(g["last"]), "ch": float(g["change_percentage"]), "src": "gate"}
    else:
        missing.append(s)

if missing:
    print("缺失:", missing, file=sys.stderr)
if len(out) < len(COINS) * 0.8:
    sys.exit("拿到的币种太少 (%d)，终止" % len(out))

with open("/tmp/q32.json", "w", encoding="utf-8") as f:
    json.dump(out, f, ensure_ascii=False)
print("OK %d 币, %s" % (len(out), time.strftime("%H:%M:%S")))
for s in COINS[:3]:
    print(" ", s, out[s])
