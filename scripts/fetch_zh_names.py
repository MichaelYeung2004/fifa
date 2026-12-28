"""Fetch official Simplified Chinese names for clubs (P7223) and players (P2446) from Wikidata.
Saves results to data/zh_names_cache.json.
"""

import json
import os
import re
import sqlite3
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor

BASE_DIR = r"C:\Users\HP\.gemini\antigravity\scratch\football-manager"
MASTER_DB = os.path.join(BASE_DIR, "data", "master.db")
CACHE_PATH = os.path.join(BASE_DIR, "data", "zh_names_cache.json")

# Minimal Traditional -> Simplified map for common football characters in zh fallback labels
T2S = str.maketrans(
    "馬德聯體會樂門蘭圖亞薩倫奧蘇羅納維爾達盧貝澤萊漢傑華凱喬蓋賓齊諾庫雷迪傑斯特韋費爾斯蒂萬邁麥克萊恩茲烏岡薩雷茲裡邊衛鋒將門隊國愛爾蘭蘇格蘭荷蘭比利時葡萄牙西班牙德國法國義大利意大利巴西阿根廷烏拉圭哥倫比亞智利墨西哥美國加拿大日本韓國中國澳洲澳大利亞克羅地亞塞爾維亞波蘭捷克瑞士奧地利瑞典挪威丹麥土耳其希臘俄羅斯烏克蘭摩洛哥塞內加爾奈及利亞尼日利亞喀麥隆加納科特迪瓦埃及阿爾及利亞熱刺阿仙奴車路士曼聯曼城利物浦皇馬巴塞隆拿拜仁多蒙特國際米蘭尤文祖雲達斯聖日耳門里昂馬賽摩納哥裡爾",
    "马德联体会乐门兰图亚萨伦奥苏罗纳维尔达卢贝泽莱汉杰华凯乔盖宾齐诺库雷迪杰斯特韦费尔斯蒂万迈麦克莱恩兹乌冈萨雷兹里边卫锋将门队国爱尔兰苏格兰荷兰比利时葡萄牙西班牙德国法国义大利意大利巴西阿根廷乌拉圭哥伦比亚智利墨西哥美国加拿大日本韩国中国澳洲澳大利亚克罗地亚塞尔维亚波兰捷克瑞士奥地利瑞典挪威丹麦土耳其希腊俄罗斯乌克兰摩洛哥塞内加尔奈及利亚尼日利亚喀麦隆加纳科特迪瓦埃及阿尔及利亚热刺阿仙奴车路士曼联曼城利物浦皇马巴塞隆拿拜仁多蒙特国际米兰尤文祖云达斯圣日耳门里昂马赛摩纳哥里尔",
)

# Common HK/TW -> Mainland Chinese football term normalizations
TERM_FIXES = [
    ("足球俱乐部", ""), ("足球俱樂部", ""), ("足球会", ""), ("足球會", ""),
    ("体育俱乐部", ""), ("體育俱樂部", ""), ("竞技俱乐部", ""), ("競技俱樂部", ""),
    ("协会足球俱乐部", ""), ("俱乐部", ""), ("俱樂部", ""),
    ("曼彻斯特联", "曼联"), ("曼彻斯特城", "曼城"), ("托特纳姆热刺", "热刺"),
    ("阿森纳", "阿森纳"), ("阿仙奴", "阿森纳"), ("车路士", "切尔西"), ("車路士", "切尔西"),
    ("巴塞隆拿", "巴塞罗那"), ("祖云达斯", "尤文图斯"), ("祖雲達斯", "尤文图斯"),
    ("多蒙特", "多特蒙德"), ("巴黎圣日耳门", "巴黎圣日耳曼"), ("巴黎聖日耳門", "巴黎圣日耳曼"),
    ("拜仁慕尼黑", "拜仁慕尼黑"), ("勒沃库森", "勒沃库森"), ("利华古逊", "勒沃库森"),
    ("马德里竞技", "马德里竞技"), ("马德里体育会", "马德里竞技"), ("馬德里體育會", "马德里竞技"),
    ("毕尔巴鄂竞技", "毕尔巴鄂竞技"), ("毕尔包", "毕尔巴鄂竞技"),
    ("纽卡斯尔联", "纽卡斯尔联"), ("纽卡素", "纽卡斯尔联"), ("紐卡素", "纽卡斯尔联"),
    ("阿斯顿维拉", "阿斯顿维拉"), ("阿士东维拉", "阿斯顿维拉"),
    ("西汉姆联", "西汉姆联"), ("韦斯咸", "西汉姆联"),
    ("狼队", "狼队"), ("伍尔弗汉普顿流浪", "狼队"), ("伍尔弗汉普顿流浪者", "狼队"),
    ("布莱顿及霍夫阿尔比恩", "布莱顿"), ("白礼顿", "布莱顿"),
    ("诺丁汉森林", "诺丁汉森林"), ("诺定咸森林", "诺丁汉森林"),
    ("莱斯特城", "莱斯特城"), ("李斯特城", "莱斯特城"),
    ("南安普顿", "南安普顿"), ("修咸顿", "南安普顿"),
    ("埃弗顿", "埃弗顿"), ("爱华顿", "埃弗顿"),
    ("富勒姆", "富勒姆"), ("富咸", "富勒姆"),
    ("伯恩茅斯", "伯恩茅斯"), ("般尼茅夫", "伯恩茅斯"),
    ("伯恩利", "伯恩利"), ("般尼", "伯恩利"),
    ("利兹联", "利兹联"), ("列斯联", "利兹联"),
    ("水晶宫", "水晶宫"), ("布伦特福德", "布伦特福德"), ("宾福特", "布伦特福德"),
    ("拉齐奥", "拉齐奥"), ("拉素", "拉齐奥"), ("拿玻里", "那不勒斯"), ("那不勒斯", "那不勒斯"),
    ("费伦天拿", "佛罗伦萨"), ("阿特兰大", "亚特兰大"), ("罗马上", "罗马"),
    ("门兴格拉德巴赫", "门兴格拉德巴赫"), ("慕逊加柏", "门兴格拉德巴赫"),
    ("法兰克福", "法兰克福"), ("RB莱比锡", "RB莱比锡"), ("莱比锡红牛", "RB莱比锡"),
    ("斯图加特", "斯图加特"), ("史特加", "斯图加特"), ("沃尔夫斯堡", "沃尔夫斯堡"),
    ("沙尔克04", "沙尔克04"), ("史浩克04", "沙尔克04"), ("云达不莱梅", "不莱梅"),
    ("马赛奥林匹克", "马赛"), ("里昂奥林匹克", "里昂"), ("圣艾蒂安", "圣埃蒂安"),
    ("皇家社会", "皇家社会"), ("皇家苏斯达", "皇家社会"), ("维拉利尔", "比利亚雷亚尔"),
    ("西维尔", "塞维利亚"), ("华伦西亚", "瓦伦西亚"), ("皇家贝蒂斯", "皇家贝蒂斯"),
    ("贝迪斯", "皇家贝蒂斯"), ("基罗纳", "赫罗纳"), ("杰罗纳", "赫罗纳"),
    ("宾菲加", "本菲卡"), ("波图", "波尔图"), ("士砵亭", "葡萄牙体育"), ("阿积士", "阿贾克斯"),
    ("燕豪芬", "埃因霍温"), ("飞燕诺", "费耶诺德"),
]

LANG_PRIO = {"zh-cn": 4, "zh-hans": 3, "zh-sg": 2, "zh": 1}


def has_cjk(s: str) -> bool:
    return any("\u4e00" <= ch <= "\u9fff" for ch in s)


def clean_zh(text: str, is_club: bool = False) -> str:
    s = text.strip().translate(T2S)
    s = re.sub(r"\s*\([^)]*\)\s*$", "", s).strip()
    if is_club:
        for old, new in TERM_FIXES:
            s = s.replace(old, new)
        s = s.strip(" ·-")
    return s


def sparql_batch(prop: str, ids: list, is_club: bool = False) -> dict:
    values = " ".join(f'"{i}"' for i in ids)
    q = f"""
    SELECT ?tmId ?lbl (LANG(?lbl) AS ?lang) WHERE {{
      VALUES ?tmId {{ {values} }}
      ?item wdt:{prop} ?tmId .
      ?item rdfs:label ?lbl .
      FILTER(LANG(?lbl) IN ("zh-cn", "zh-hans", "zh-sg", "zh"))
    }}
    """
    url = "https://query.wikidata.org/sparql?format=json&query=" + urllib.parse.quote(q)
    for attempt in range(4):
        try:
            req = urllib.request.Request(
                url,
                headers={"User-Agent": "PitchChronicleBot/1.0 (https://github.com/MichaelYeung2004/fifa)"},
            )
            with urllib.request.urlopen(req, timeout=35) as r:
                data = json.loads(r.read().decode("utf-8"))
            best = {}
            for b in data["results"]["bindings"]:
                tid = b["tmId"]["value"]
                lbl = b["lbl"]["value"]
                lang = b["lang"]["value"]
                if not has_cjk(lbl):
                    continue
                prio = LANG_PRIO.get(lang, 0)
                if tid not in best or prio > best[tid][0]:
                    best[tid] = (prio, clean_zh(lbl, is_club=is_club))
            return {k: v[1] for k, v in best.items()}
        except Exception as e:
            wait = 2.0 * (attempt + 1)
            print(f"  [retry {attempt+1}] {prop} batch err: {e}, sleeping {wait}s", flush=True)
            time.sleep(wait)
    return {}


def main():
    cache = {"clubs": {}, "players": {}}
    if os.path.exists(CACHE_PATH):
        with open(CACHE_PATH, encoding="utf-8") as f:
            cache = json.load(f)

    conn = sqlite3.connect(MASTER_DB)

    # 1. Fetch ALL clubs (2,081)
    club_ids = [str(r[0]) for r in conn.execute("SELECT club_id FROM clubs ORDER BY club_id").fetchall()]
    missing_clubs = [c for c in club_ids if c not in cache["clubs"]]
    print(f"[1/2] Fetching Chinese names for {len(missing_clubs)} clubs from Wikidata (P7223)...", flush=True)
    club_batches = [missing_clubs[i : i + 300] for i in range(0, len(missing_clubs), 300)]
    for idx, batch in enumerate(club_batches, 1):
        res = sparql_batch("P7223", batch, is_club=True)
        cache["clubs"].update(res)
        print(f"  Club batch {idx}/{len(club_batches)}: +{len(res)} zh names (total {len(cache['clubs'])})", flush=True)
        time.sleep(0.4)

    # 2. Fetch ALL notable & Big-5/2nd-tier players (priority: potential >= 66 or played in tracked leagues -> ~32,000 players!)
    p_rows = conn.execute(
        """SELECT DISTINCT p.player_id
           FROM players p
           LEFT JOIN player_seasons ps ON p.player_id = ps.player_id
           LEFT JOIN club_seasons cs ON ps.club_id = cs.club_id AND ps.season = cs.season
           WHERE p.potential >= 67 OR cs.league_code IS NOT NULL
           ORDER BY p.potential DESC"""
    ).fetchall()
    conn.close()

    player_ids = [str(r[0]) for r in p_rows]
    missing_players = [p for p in player_ids if p not in cache["players"]]
    print(f"[2/2] Fetching Chinese names for {len(missing_players)} top/Big5+2nd players from Wikidata (P2446)...", flush=True)

    p_batches = [missing_players[i : i + 350] for i in range(0, len(missing_players), 350)]

    def work(args):
        idx, batch = args
        res = sparql_batch("P2446", batch, is_club=False)
        time.sleep(0.35)
        return idx, res

    done_cnt = 0
    with ThreadPoolExecutor(max_workers=3) as ex:
        for idx, res in ex.map(work, enumerate(p_batches, 1)):
            cache["players"].update(res)
            done_cnt += 1
            if done_cnt % 10 == 0 or done_cnt == len(p_batches):
                print(f"  Player batch {done_cnt}/{len(p_batches)}: total {len(cache['players'])} authentic zh names", flush=True)
                with open(CACHE_PATH, "w", encoding="utf-8") as f:
                    json.dump(cache, f, ensure_ascii=False)

    with open(CACHE_PATH, "w", encoding="utf-8") as f:
        json.dump(cache, f, ensure_ascii=False)
    print(f"DONE! Cached {len(cache['clubs'])} clubs & {len(cache['players'])} players official Chinese names!", flush=True)


if __name__ == "__main__":
    main()
