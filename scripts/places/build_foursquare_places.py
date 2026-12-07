#!/usr/bin/env python3
"""مولّد دليل الأماكن من Foursquare OS Places لمصر.

المصدر الرسمي المفتوح: Foursquare OS Places (Apache-2.0) على Source Cooperative
(مرآة GeoParquet مجانية، بلا حساب ولا مفتاح):
  https://source.coop/fused/fsq-os-places
  s3://us-west-2.opendata.source.coop/fused/fsq-os-places/<release>/places/*.parquet

التشغيل:  python3 scripts/places/build_foursquare_places.py
المتطلبات: python3 + duckdb (pip install duckdb) + إنترنت.

بيكتب:
  js/places/index.js          فهرس المناطق (صغير، محمّل مع الصفحة)
  js/places/<region>.js        ملف لكل منطقة/مربع (بيتحمّل عند الحاجة بس)
"""
import json
import math
import os
import sys

import duckdb

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT_DIR = os.path.join(ROOT, "js", "places")
CACHE = os.environ.get("FSQ_CACHE", "/tmp/fsq-eg-places.parquet")

RELEASE = "2025-02-06"
BASE = f"https://s3.us-west-2.amazonaws.com/us-west-2.opendata.source.coop/fused/fsq-os-places/{RELEASE}/places"
FILES = 81  # 0.parquet .. 80.parquet

# أكبر مدن مصر + ميت غمر (موقع البرج). المربع بيدوّر على أوسع تغطية حضرية حوالين مركز المدينة.
CITIES = [
    ("mit-ghamr", "ميت غمر", "Mit Ghamr", 30.7152, 31.2592, 0.20, 0.24),
    ("mansoura", "المنصورة", "Mansoura", 31.0409, 31.3785, 0.20, 0.24),
    ("tanta", "طنطا", "Tanta", 30.7865, 31.0004, 0.18, 0.20),
    ("mahalla", "المحلة الكبرى", "El-Mahalla El-Kubra", 30.9706, 31.1668, 0.14, 0.16),
    ("cairo", "القاهرة", "Cairo", 30.0444, 31.2357, 0.30, 0.32),
    ("giza", "الجيزة", "Giza", 30.0131, 31.2089, 0.22, 0.26),
    ("shubra", "شبرا الخيمة", "Shubra El-Kheima", 30.1286, 31.2422, 0.15, 0.18),
    ("new-cairo", "القاهرة الجديدة", "New Cairo", 30.0300, 31.4700, 0.18, 0.22),
    ("october", "6 أكتوبر", "6th of October", 29.9285, 30.9188, 0.18, 0.22),
    ("alexandria", "الإسكندرية", "Alexandria", 31.2001, 29.9187, 0.22, 0.26),
    ("zagazig", "الزقازيق", "Zagazig", 30.5877, 31.5020, 0.16, 0.18),
    ("banha", "بنها", "Banha", 30.4660, 31.1840, 0.14, 0.16),
    ("damietta", "دمياط", "Damietta", 31.4165, 31.8133, 0.16, 0.18),
    ("kafr-elsheikh", "كفر الشيخ", "Kafr El Sheikh", 31.1100, 30.9400, 0.16, 0.18),
    ("damanhur", "دمنهور", "Damanhur", 31.0341, 30.4682, 0.16, 0.18),
    ("portsaid", "بورسعيد", "Port Said", 31.2653, 32.3019, 0.16, 0.18),
    ("ismailia", "الإسماعيلية", "Ismailia", 30.5965, 32.2715, 0.16, 0.18),
    ("suez", "السويس", "Suez", 29.9668, 32.5498, 0.18, 0.20),
    ("benisuef", "بني سويف", "Beni Suef", 29.0661, 31.0994, 0.16, 0.18),
    ("faiyum", "الفيوم", "Faiyum", 29.3084, 30.8428, 0.16, 0.18),
    ("minya", "المنيا", "Minya", 28.1099, 30.7503, 0.16, 0.18),
    ("asyut", "أسيوط", "Asyut", 27.1809, 31.1837, 0.16, 0.18),
    ("sohag", "سوهاج", "Sohag", 26.5591, 31.6957, 0.16, 0.18),
    ("qena", "قنا", "Qena", 26.1551, 32.7160, 0.14, 0.16),
    ("luxor", "الأقصر", "Luxor", 25.6872, 32.6396, 0.14, 0.16),
    ("aswan", "أسوان", "Aswan", 24.0889, 32.8998, 0.14, 0.16),
    ("hurghada", "الغردقة", "Hurghada", 27.2579, 33.8116, 0.20, 0.24),
    ("sharm", "شرم الشيخ", "Sharm El Sheikh", 27.9158, 34.3300, 0.20, 0.24),
    ("arish", "العريش", "Arish", 31.1316, 33.7984, 0.14, 0.16),
    ("matruh", "مرسى مطروح", "Marsa Matruh", 31.3543, 27.2372, 0.14, 0.16),
]

MAX_ROWS_PER_FILE = 4000

# تصنيف Foursquare (نص هرمي إنجليزي) → نفس مفردات دليل Overture اللي البحث بيفهمها.
# الأخص الأول: «cafe» قبل «restaurant» مش مطلوب، بس الترتيب مهم في حالات زي
# «convenience store» قبل «store» و«fuel station» قبل «station».
CATEGORY_RULES = [
    ("pharmacy", "pharmacy_and_drug_store"),
    ("hospital", "hospital"),
    ("medical center", "specialized_medical_facility"),
    ("dentist", "dental_clinic"),
    ("orthodontist", "dental_clinic"),
    ("physician", "health_care"),
    ("doctor", "health_care"),
    ("diagnostic", "diagnostics_imaging_or_lab_service"),
    ("laborator", "diagnostics_imaging_or_lab_service"),
    ("medical lab", "diagnostics_imaging_or_lab_service"),
    ("clinic", "health_care"),
    ("optometrist", "vision_or_eye_care_clinic"),
    ("optician", "vision_or_eye_care_clinic"),
    ("physical therapy", "physical_medicine_and_rehabilitation"),
    ("supermarket", "supermarket"),
    ("convenience store", "convenience_store"),
    ("grocery", "grocery_store"),
    ("discount store", "discount_store"),
    ("department store", "department_store"),
    ("warehouse club", "warehouse_club_store"),
    ("farmers market", "farmers_market"),
    ("fruit", "farmers_market"),
    ("vegetable", "farmers_market"),
    ("butcher", "butcher_shop"),
    ("meat", "butcher_shop"),
    ("seafood", "seafood_market"),
    ("fish market", "seafood_market"),
    ("bakery", "bakery"),
    ("dessert", "bakery"),
    ("cafe", "cafe"),
    ("coffee", "coffee_shop"),
    ("juice", "smoothie_juice_bar"),
    ("bar", "bar"),
    ("pizzeria", "restaurant"),
    ("fast food", "fast_food_restaurant"),
    ("food truck", "food_truck_stand"),
    ("restaurant", "restaurant"),
    ("food court", "food_service"),
    ("fuel station", "gas_station"),
    ("gas station", "gas_station"),
    ("bank", "bank_or_credit_union"),
    ("atm", "atm"),
    ("elementary school", "elementary_school"),
    ("middle school", "middle_school"),
    ("high school", "high_school"),
    ("school", "place_of_learning"),
    ("university", "college_university"),
    ("college", "college_university"),
    ("preschool", "preschool"),
    ("kindergarten", "preschool"),
    ("mosque", "muslim_place_of_worship"),
    ("clothing", "fashion_and_apparel_store"),
    ("fashion", "fashion_and_apparel_store"),
    ("shoe", "fashion_and_apparel_store"),
    ("jewel", "fashion_and_apparel_store"),
    ("electronics", "electronics_store"),
    ("mobile phone", "electronics_store"),
    ("computer", "electronics_store"),
    ("hardware", "hardware_home_and_garden_store"),
    ("construction supplies", "hardware_home_and_garden_store"),
    ("home store", "hardware_home_and_garden_store"),
    ("furniture", "hardware_home_and_garden_store"),
    ("garden center", "hardware_home_and_garden_store"),
    ("hair salon", "personal_care_and_beauty_store"),
    ("barber", "personal_care_and_beauty_store"),
    ("beauty", "personal_or_beauty_service"),
    ("spa", "wellness_service"),
    ("hotel", "lodging"),
    ("resort", "lodging"),
    ("motel", "lodging"),
    ("guest house", "lodging"),
    ("laundry", "laundry_service"),
    ("dry clean", "laundry_service"),
    ("printing", "printing_service"),
    ("copy", "printing_service"),
    ("shopping mall", "shopping_mall"),
    ("travel agency", "travel_service"),
    ("pet", "animal_and_pet_store"),
    ("specialty store", "specialty_store"),
]


def category_token(labels):
    if not labels:
        return ""
    text = " > ".join(str(label).lower() for label in labels)
    for needle, token in CATEGORY_RULES:
        if needle in text:
            return token
    return str(labels[0]).split(">")[-1].strip().lower().replace(" ", "_").replace(",", "")


def ensure_cache():
    if os.path.exists(CACHE):
        return CACHE
    con = duckdb.connect()
    con.execute("INSTALL httpfs; LOAD httpfs;")
    con.execute("SET threads=8")
    files = ",".join(f"'{BASE}/{i}.parquet'" for i in range(FILES))
    con.execute(f"""
        COPY (
            SELECT fsq_place_id, name, latitude, longitude, address, tel, date_closed, fsq_category_labels
            FROM read_parquet([{files}])
            WHERE country = 'EG' AND latitude BETWEEN 21.9 AND 31.8 AND longitude BETWEEN 24.5 AND 37.0
        ) TO '{CACHE}' (FORMAT parquet, COMPRESSION zstd)
    """)
    return CACHE


def haversine(lat1, lon1, lat2, lon2):
    to_rad = math.radians
    dlat = to_rad(lat2 - lat1)
    dlon = to_rad(lon2 - lon1)
    h = math.sin(dlat / 2) ** 2 + math.cos(to_rad(lat1)) * math.cos(to_rad(lat2)) * math.sin(dlon / 2) ** 2
    return 2 * 6371 * math.asin(min(1, math.sqrt(h)))


def load_rows():
    con = duckdb.connect()
    rows = con.execute(f"""
        SELECT name, fsq_category_labels, address, tel, latitude, longitude
        FROM '{ensure_cache()}'
        WHERE date_closed IS NULL AND name IS NOT NULL AND length(trim(name)) > 0
    """).fetchall()
    return rows


def place_row(row):
    name, labels, address, tel, lat, lon = row
    return [
        str(name).strip()[:90],
        category_token(labels),
        str(address or "").strip()[:70],
        str(tel or "").strip()[:24],
        round(float(lat), 5),
        round(float(lon), 5),
        1,
    ]


def assign_cities(rows):
    """كل مكان بيتنسب لأقرب مدينة مربعه بيغطيه (لو بيغطيه أكتر من واحدة)."""
    buckets = {city[0]: [] for city in CITIES}
    for row in rows:
        lat, lon = float(row[4]), float(row[5])
        best = None
        for cid, _ar, _en, clat, clon, dlat, dlon in CITIES:
            if abs(lat - clat) <= dlat and abs(lon - clon) <= dlon:
                score = math.hypot((lat - clat) / dlat, (lon - clon) / dlon)
                if best is None or score < best[0]:
                    best = (score, cid)
        if best:
            buckets[best[1]].append(row)
    return buckets


def split_cell(city, bbox, rows, depth=0):
    """يقسم المربع نصين بالطول أو العرض لحد ما كل ملف يبقى تحت الحد."""
    if len(rows) <= MAX_ROWS_PER_FILE or depth > 14:
        return [(bbox, rows)]
    lat0, lon0, lat1, lon1 = bbox
    if (lat1 - lat0) >= (lon1 - lon0):
        mid = (lat0 + lat1) / 2
        left = [row for row in rows if float(row[4]) < mid]
        right = [row for row in rows if float(row[4]) >= mid]
        halves = [([lat0, lon0, mid, lon1], left), ([mid, lon0, lat1, lon1], right)]
    else:
        mid = (lon0 + lon1) / 2
        low = [row for row in rows if float(row[5]) < mid]
        high = [row for row in rows if float(row[5]) >= mid]
        halves = [([lat0, lon0, lat1, mid], low), ([lat0, mid, lat1, lon1], high)]
    out = []
    for half_bbox, half_rows in halves:
        if half_rows:
            out.extend(split_cell(city, half_bbox, half_rows, depth + 1))
    return out


def tiles_for(city, rows):
    cid, _ar, _en, clat, clon, dlat, dlon = city
    if not rows:
        return []
    bbox = [round(clat - dlat, 5), round(clon - dlon, 5), round(clat + dlat, 5), round(clon + dlon, 5)]
    cells = split_cell(city, bbox, rows)
    out = []
    for index, (cell_bbox, cell_rows) in enumerate(cells):
        suffix = "" if len(cells) == 1 else f"-{index + 1}"
        out.append((f"eg-{cid}{suffix}", cell_bbox, cell_rows))
    return out


def main():
    rows = load_rows()
    print(f"أماكن مصر من Foursquare: {len(rows)}")
    buckets = assign_cities(rows)
    os.makedirs(OUT_DIR, exist_ok=True)
    for stale in os.listdir(OUT_DIR):
        if stale.endswith(".js"):
            os.remove(os.path.join(OUT_DIR, stale))

    index = {
        "v": 1,
        "source": f"Foursquare OS Places release {RELEASE} via Source Cooperative",
        "license": "Apache-2.0",
        "generated": "2026-12-07",
        "cities": [
            {"id": c[0], "name_ar": c[1], "name_en": c[2], "center": [c[3], c[4]]} for c in CITIES
        ],
        "regions": [],
    }
    total_bytes = 0
    for city in CITIES:
        cells = tiles_for(city, buckets[city[0]])
        for region_id, bbox, cell_rows in cells:
            payload = {
                "city": city[0],
                "bbox": bbox,
                "places": [place_row(row) for row in cell_rows],
            }
            body = "window.MANZIL_PLACES_REGIONS=window.MANZIL_PLACES_REGIONS||{};" \
                   f"window.MANZIL_PLACES_REGIONS[{json.dumps(region_id)}]={json.dumps(payload, ensure_ascii=False, separators=(',', ':'))};\n"
            path = os.path.join(OUT_DIR, region_id + ".js")
            with open(path, "w", encoding="utf-8") as handle:
                handle.write(body)
            size = len(body.encode("utf-8"))
            total_bytes += size
            index["regions"].append([region_id, city[0], bbox, len(cell_rows)])

    index_body = "window.MANZIL_PLACES_INDEX=" + json.dumps(index, ensure_ascii=False, separators=(",", ":")) + ";\n"
    with open(os.path.join(OUT_DIR, "index.js"), "w", encoding="utf-8") as handle:
        handle.write(index_body)
    print(f"مناطق: {len(index['regions'])} ملف، إجمالي {total_bytes/1024:.0f} كيلوبايت، الفهرس {len(index_body)/1024:.1f} كيلوبايت")
    import gzip
    gz = sum(len(gzip.compress(open(os.path.join(OUT_DIR, f), 'rb').read(), 9)) for f in os.listdir(OUT_DIR))
    print(f"بعد gzip: {gz/1024:.0f} كيلوبايت")
    biggest = sorted(index["regions"], key=lambda r: -r[3])[:5]
    for region in biggest:
        print(f"  {region[0]}: {region[3]} مكان")
    mit = [r for r in index["regions"] if r[1] == "mit-ghamr"]
    print("ميت غمر:", sum(r[3] for r in mit), "مكان")


if __name__ == "__main__":
    sys.exit(main())
