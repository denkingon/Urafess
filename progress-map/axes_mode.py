"""夜の時計を「三つの軸」で揃えた並び（12/08 本人「夜の時計をこの三つで揃えたりできる？」）。
CLOCK_BY=axes を付けて gen9.py を動かすと、角度を当日の流れではなく三つの軸で分けた
project/NightClockAxes.dc.html を作る。軸の中の並びは、いままでどおり当日の流れの順。
表（data.py）はそのまま。ここでは読み込んだ表を、この並び用に置きかえるだけ。
"""

# 裏の字のうち、時間帯（sec）に付いていたものを、どの軸の裏に置くか
URA_SEC = {
    "裏フェスグループLINE": "kabe",
    "反省でルールが変わる": "hako",
    "ソルト二階のアイス奢り大会": "yume",
    "ホーム画面に残る新字": "kabe",
    "心に残す印": "yume",
    "噂 ─ まだ空席": "kabe",
    "裏フェスはイータが今夜も生きているという証明": "hako",
}
# 裏の字のずらし（度）。CLOCK_BY=axes RESET=1 python3 -I -B tools/ura_shifts.py で探した値
URA_SHIFT = {
    "反省でルールが変わる": -6.4, "ソルト二階のアイス奢り大会": -19.7, "名簿に16人": 17.0, "行動ログ→役職比の統計": -21.0,
    "ホーム画面に残る新字": 21.0, "心に残す印": -1.0, "次の試合のミームになる": 29.9, "世界に出る動画": -1.2,
    "裏フェスはイータが今夜も生きているという証明": -12.0,  # 「アイス奢り大会」と続けて読めないように離す
}
URA_RLA = 16.0  # 裏の輪の名前（いた人・イータ・SFC・世界）の角度。RELAX=search で探した値


def apply(D):
    name = {a["k"]: a["name"] for a in D.AXES}
    D.CLOCK_BY = "axes"
    D.CLOCK_FILE = "NightClockAxes.dc.html"
    D.SECTORS = [a["name"] for a in D.AXES]
    D.URA_RLA = URA_RLA
    D.RAY_SEC = name["yume"]  # 段階の名前（妄想・問い…）を並べる光線：アートダイレクトの入口
    order = {s: i for i, s in enumerate(["召集", "集合", "説明・チーム分け", "ドロケイ", "結果・反省", "増やし鬼", "最後の発表", "イータへ・アイス", "後", "土台", "前"])}
    D.ITEMS.sort(key=lambda it: order[it["sec"]])  # 軸の中は当日の流れの順（並びが安定するように、元の時間帯で並べ直す）
    for it in D.ITEMS:
        it["time_sec"] = it["sec"]
        it["sec"] = name[it["x"]]
    for u in D.URA_SOLID + D.URA_PLANNED + D.URA_EMPTY + [D.MOTTO]:
        if "sec" in u:
            u["sec"] = name[URA_SEC[u["txt"]]]
        u["shift"] = URA_SHIFT.get(u["txt"], 0)
