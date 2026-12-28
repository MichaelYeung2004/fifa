import os
import urllib.request
from concurrent.futures import ThreadPoolExecutor

OUT_DIR = r"C:\Users\HP\.gemini\antigravity\scratch\football-manager\data_raw\transfermarkt"
os.makedirs(OUT_DIR, exist_ok=True)

RAW = "https://raw.githubusercontent.com/salimt/football-datasets/main/"
MEDIA = "https://media.githubusercontent.com/media/salimt/football-datasets/main/"

FILES = [
    ("player_profiles.csv", RAW + "datalake/transfermarkt/player_profiles/player_profiles.csv"),
    ("player_market_value.csv", RAW + "datalake/transfermarkt/player_market_value/player_market_value.csv"),
    ("player_performances.csv", MEDIA + "datalake/transfermarkt/player_performances/player_performances.csv"),
    ("transfer_history.csv", MEDIA + "datalake/transfermarkt/transfer_history/transfer_history.csv"),
    ("player_injuries.csv", RAW + "datalake/transfermarkt/player_injuries/player_injuries.csv"),
    ("team_details.csv", RAW + "datalake/transfermarkt/team_details/team_details.csv"),
    ("team_competitions_seasons.csv", RAW + "datalake/transfermarkt/team_competitions_seasons/team_competitions_seasons.csv"),
    ("team_children.csv", RAW + "datalake/transfermarkt/team_children/team_children.csv"),
]

def download_one(item):
    name, url = item
    dest = os.path.join(OUT_DIR, name)
    if os.path.exists(dest) and os.path.getsize(dest) > 10000:
        print(f"[SKIP] {name} already exists ({os.path.getsize(dest)/1e6:.1f} MB)", flush=True)
        return
    for attempt in range(3):
        try:
            print(f"[START] {name} (attempt {attempt+1})...", flush=True)
            req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
            with urllib.request.urlopen(req, timeout=180) as resp:
                tmp = dest + ".part"
                total = 0
                with open(tmp, "wb") as f:
                    while True:
                        chunk = resp.read(1024 * 256)
                        if not chunk:
                            break
                        f.write(chunk)
                        total += len(chunk)
                os.replace(tmp, dest)
                print(f"[DONE] {name} ({total/1e6:.1f} MB)", flush=True)
                return
        except Exception as e:
            print(f"[ERR] {name} attempt {attempt+1}: {e}", flush=True)
    raise RuntimeError(f"Failed to download {name}")

if __name__ == "__main__":
    with ThreadPoolExecutor(max_workers=4) as ex:
        list(ex.map(download_one, FILES))
    print("ALL DOWNLOADS COMPLETE!", flush=True)
