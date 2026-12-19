"""
Uji responsif visual: membuka halaman utama pada 7 lebar layar dan memastikan TIDAK ada
horizontal overflow. Backend Supabase ditiru (mock) lewat route interception, sehingga
tes ini tidak membutuhkan proyek Supabase nyata.

Jalankan:
  VITE_SUPABASE_URL=https://mock.supabase.co VITE_SUPABASE_ANON_KEY=mock VITE_BASE_PATH=/ npm run build -- --outDir dist-mock
  npx vite preview --outDir dist-mock --port 4173 &
  python3 tests/visual/check_responsive.py
"""
import base64, json, sys, os
from playwright.sync_api import sync_playwright

BASE = os.environ.get("APP_URL", "http://localhost:4173/")
OUT = os.environ.get("SHOT_DIR", "/tmp/shots")
WIDTHS = [320, 375, 390, 430, 768, 1024, 1440]
os.makedirs(OUT, exist_ok=True)

def b64(d): return base64.urlsafe_b64encode(json.dumps(d).encode()).decode().rstrip("=")
JWT = f"{b64({'alg':'HS256','typ':'JWT'})}.{b64({'sub':'u1','role':'authenticated','exp':4102444800})}.sig"
SESSION = {"access_token": JWT, "refresh_token": "r", "token_type": "bearer", "expires_in": 999999,
           "expires_at": 4102444800, "user": {"id": "u1", "aud": "authenticated", "email": "admin@krisna.test"}}

def order(i, status="waiting", pos=None, prio="normal"):
    return {"id": f"00000000-0000-0000-0000-00000000000{i}", "seq": i, "order_code": f"KD-261219-00{i}",
            "customer_name": f"Pelanggan dengan Nama Yang Sangat Panjang Sekali Nomor {i}", "customer_phone": "081234567890",
            "category_id": "c1", "job_name": f"Spanduk grand opening toko ukuran besar {i}", "specification": "Full color laminasi doff",
            "size": "3 x 1 m", "material": "Flexi 280gr", "quantity": 2, "color": "Full color", "notes": "Catatan", "admin_notes": None,
            "received_at": "2026-12-19T01:00:00Z", "deadline": "2026-12-20T05:00:00Z", "estimated_completion": "2026-12-20T05:00:00Z",
            "status": status, "priority": prio, "hold_reason": "Menunggu file" if status == "on_hold" else None, "held_at": None,
            "started_at": None, "completed_at": None, "cancelled_at": None, "cancel_reason": None,
            "price": 1500000, "discount": 50000, "down_payment": 500000, "total": 1450000, "balance": 950000,
            "payment_status": "partial", "is_draft": False, "deleted_at": None, "created_at": "2026-12-19T01:00:00Z",
            "updated_at": "2026-12-19T01:00:00Z", "category": {"name": "Banner/spanduk"}, "queue_position": pos}

ORDERS = [order(1, "waiting", 1), order(2, "waiting", 2, "urgent"), order(3, "processing"), order(4, "on_hold"),
          order(5, "quality_check"), order(6, "ready")]
STATS = {"active": 6, "waiting": 2, "processing": 1, "on_hold": 1, "quality_check": 1, "ready": 1, "completed_today": 3, "late": 1,
         "next_queue": [{"id": o["id"], "order_code": o["order_code"], "customer_name": o["customer_name"], "job_name": o["job_name"],
                         "priority": o["priority"], "deadline": o["deadline"], "received_at": o["received_at"], "position": i + 1} for i, o in enumerate(ORDERS[:2])],
         "due_soon": [{"id": ORDERS[0]["id"], "order_code": ORDERS[0]["order_code"], "customer_name": ORDERS[0]["customer_name"], "job_name": ORDERS[0]["job_name"], "status": "waiting", "deadline": "2026-12-19T03:00:00Z"}],
         "recent_activity": [{"order_id": ORDERS[0]["id"], "order_code": ORDERS[0]["order_code"], "customer_name": ORDERS[0]["customer_name"], "from_status": None, "to_status": "waiting", "at": "2026-12-19T01:00:00Z"}],
         "chart": [{"day": f"2026-12-{d:02d}", "incoming": d % 5, "completed": d % 4} for d in range(6, 20)]}
SUMMARY = {"incoming": 12, "completed": 8, "cancelled": 1, "late": 2, "on_hold": 1, "avg_production_seconds": 90000,
           "total_transaction": 15000000, "total_paid": 9000000, "total_balance": 6000000}
PUBLIC = {"found": True, "order": {"order_code": "KD-261219-001", "job_name": "Spanduk grand opening toko ukuran besar", "received_at": "2026-12-19T01:00:00Z",
          "status": "processing", "estimated_completion": "2026-12-20T05:00:00Z", "completed_at": None, "cancelled_at": None,
          "history": [{"status": "waiting", "at": "2026-12-19T01:00:00Z"}, {"status": "processing", "at": "2026-12-19T02:00:00Z"}],
          "shop": {"name": "KRISNA DIGITAL", "whatsapp": "6281234567890"}}}

def handler(route, request):
    url = request.url
    path = url.split("mock.supabase.co", 1)[1].split("?")[0]
    accept = request.headers.get("accept", "")
    def ok(body, status=200): route.fulfill(status=status, content_type="application/json", headers={"access-control-allow-origin": "*", "content-range": "0-0/6"}, body=json.dumps(body))
    if request.method == "OPTIONS":
        return route.fulfill(status=204, headers={"access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*"})
    if path.endswith("/rpc/is_admin"): return ok(True)
    if path.endswith("/rpc/dashboard_stats"): return ok(STATS)
    if path.endswith("/rpc/report_summary"): return ok(SUMMARY)
    if "/functions/v1/track-order" in path: return ok(PUBLIC)
    if path.endswith("/v_queue"):
        rows = [{"id": o["id"], "queue_position": o["queue_position"]} for o in ORDERS if o["queue_position"]]
        if "id=eq." in url:
            oid = url.split("id=eq.")[1].split("&")[0]
            return ok([r for r in rows if r["id"] == oid])
        return ok(rows)
    if path.endswith("/orders"):
        if "id=eq." in url:
            oid = url.split("id=eq.")[1].split("&")[0]
            return ok([o for o in ORDERS if o["id"] == oid])
        return ok(ORDERS)
    if path.endswith("/order_categories"): return ok([{"id": "c1", "name": "Banner/spanduk", "sort_order": 1, "is_active": True}])
    if path.endswith("/app_settings"): return ok([{"key": "business", "value": {"name": "KRISNA DIGITAL", "address": "Jl. Contoh No. 1", "whatsapp": "6281234567890", "logo_path": ""}}])
    if path.endswith("/tracking_tokens"): return ok([{"token": "AB12-CD34-EF56-0A1B"}])
    if path.endswith("/order_attachments") or path.endswith("_logs"): return ok([])
    return ok([])

PAGES = [
    ("track", "#/track?k=AB12-CD34-EF56-0A1B", "Progres pesanan"), ("login", "#/login", ""), ("dashboard", "#/", "Antrean berikutnya"),
    ("queue", "#/queue", "Antrean menunggu"), ("board", "#/board", "KD-261219-001"),
    ("new", "#/orders/new", "Informasi pelanggan"), ("detail", "#/orders/00000000-0000-0000-0000-000000000001", "Riwayat status"),
    ("history", "#/history", "Riwayat pesanan"), ("reports", "#/reports", "Total transaksi"), ("settings", "#/settings", "Identitas KRISNA DIGITAL"),
    ("receipt", "#/orders/00000000-0000-0000-0000-000000000001/receipt?f=80mm", "Scan untuk lacak"),
]

fails = []
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    for w in WIDTHS:
        ctx = browser.new_context(viewport={"width": w, "height": 800}, device_scale_factor=1)
        ctx.add_init_script(f"localStorage.setItem('sb-mock-auth-token', {json.dumps(json.dumps(SESSION))});")
        ctx.route("https://mock.supabase.co/**", handler)
        page = ctx.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        for name, hash_, expect in PAGES:
            page.goto(BASE + hash_)
            page.wait_for_timeout(900)
            m = page.evaluate("""() => ({sw: document.documentElement.scrollWidth, iw: window.innerWidth,
                offenders: [...document.querySelectorAll('body *')].filter(e => { const r = e.getBoundingClientRect(); if (!(r.width > 0 && r.right > window.innerWidth + 1) || getComputedStyle(e).position === 'fixed') return false; for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) { const o = getComputedStyle(a).overflowX; if (o === 'auto' || o === 'scroll' || o === 'hidden') return false } return true }).slice(0, 3).map(e => e.tagName + '.' + String(e.className).slice(0, 60))})""")
            bad = m["sw"] > m["iw"] + 1
            if expect and expect not in page.inner_text('body'):
                fails.append((w, name, 'KONTEN TIDAK TAMPIL: ' + expect)); print(f'{w:>5} {name:<9} KONTEN TIDAK TAMPIL'); continue
            if bad: fails.append((w, name, m))
            if name in ("board", "dashboard", "track", "new") and w in (320, 390, 1440):
                page.screenshot(path=f"{OUT}/{name}-{w}.png", full_page=False)
            print(f"{w:>5} {name:<9} scrollWidth={m['sw']:<5} {'OVERFLOW' if bad else 'ok'} {m['offenders'] if bad else ''}")
        if errors: print("  JS errors @", w, errors[:3])
        ctx.close()
    browser.close()

print("\nHASIL:", "GAGAL" if fails else "LULUS — tidak ada horizontal overflow", fails[:5])
sys.exit(1 if fails else 0)
