#!/usr/bin/env python3
"""把 report.html 排成 PDF＋逐頁 PNG，並做版面檢查。

用法：
  python3 render.py <工作目錄>/report.html --name "日月光投控-3711-個股完整研究.pdf" [--png] [--contact]

會做的事：
  1. 把 skill 內建的 assets（字型、CSS、封面圖、logo）同步到 report.html 旁的 assets/
  2. qa_report.lint_html 文字面檢查
  3. Chromium 開頁、等字型載完，逐頁量版面：
     尺寸、內容壓到頁尾、文字溢出格子、圖內文字互撞、字級過小、下方大片留白、
     橘色用在負數、指定字型沒載入
  4. 輸出向量 PDF（文字可選取、可搜尋）＋ preview/ 每頁 1x JPG（眼看用）
     --png：另出 2x PNG（社群用）；--contact：另出縮圖總覽；--raster-pdf：另出整頁圖片版 PDF
  5. 從 PDF 抽文字再掃一次模型字樣與日期（掃的是讀者真正看到的字）
  結果寫到 exports/render-qa.json；有 error 時結束碼 1。
"""
from __future__ import annotations

import argparse
from contextlib import ExitStack
import glob
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
SKILL_ROOT = HERE.parent
ASSETS_SRC = SKILL_ROOT / "assets"
sys.path.insert(0, str(HERE))
import qa_report  # noqa: E402

PAGE_W, PAGE_H = 1080, 1527

LAYOUT_JS = r"""
() => {
  const ORANGE = 'rgb(232, 80, 15)';
  const res = {fonts:{}, pages:[]};
  for (const f of ['JCV Sans','JCV Serif','Gloock']) res.fonts[f] = document.fonts.check(`20px "${f}"`);
  const pages = [...document.querySelectorAll('.page')].filter(p => !p.parentElement.closest('.page'));
  pages.forEach((pg, i) => {
    const r = pg.getBoundingClientRect();
    const out = {index:i+1, slot:pg.dataset.slot||'', cls:pg.className, issues:[], small_fonts:{}};
    const add = (level, type, msg) => out.issues.push({level, type, msg});
    if (Math.round(r.width)!==1080 || Math.round(r.height)!==1527) add('error','size',`頁面尺寸 ${Math.round(r.width)}×${Math.round(r.height)}，應為 1080×1527`);
    const isCover = pg.classList.contains('cover'), isBack = pg.classList.contains('back');
    const foot = pg.querySelector(':scope > .foot, :scope > .coverfoot');
    const footTop = foot ? foot.getBoundingClientRect().top : r.bottom - 60;
    const inner = pg.querySelector(':scope > .inner, :scope > .covermain');
    let maxBottom = r.top + 58, worst = null;
    const desc = el => {
      const t = (el.innerText||el.textContent||'').trim().replace(/\s+/g,' ');
      return (el.className && typeof el.className==='string' ? '.'+el.className.split(' ')[0]+' ' : el.tagName.toLowerCase()+' ') + '「'+t.slice(0,24)+'」';
    };
    if (inner) {
      inner.querySelectorAll('*').forEach(el => {
        const cs = getComputedStyle(el);
        if (cs.display==='none' || cs.visibility==='hidden' || cs.position==='fixed') return;
        if (el.closest('svg') && el.tagName.toLowerCase()!=='svg') return;
        const b = el.getBoundingClientRect();
        if (b.width<1 || b.height<1) return;
        if (b.bottom > maxBottom) { maxBottom = b.bottom; worst = el; }
        if (b.right > r.right - 24 || b.left < r.left + 24) add('error','overflow-x',`超出左右邊界 ${desc(el)}`);
        const leaf = el.children.length===0 || ['td','th'].includes(el.tagName.toLowerCase());
        if (leaf && el.scrollWidth > el.clientWidth + 2 && el.clientWidth > 0 && cs.overflowX !== 'visible')
          add('error','clip',`文字被裁切 ${desc(el)}`);
        if (!cs.display.startsWith('inline') && el.children.length === 0 && (el.textContent||'').trim()) {
          const rg = document.createRange(); rg.selectNodeContents(el);
          const tr = rg.getBoundingClientRect();
          if (tr.right > b.right + 3 || tr.left < b.left - 3)
            add('error', ['td','th'].includes(el.tagName.toLowerCase()) ? 'cell-overflow' : 'text-overflow', `文字超出所在的格子 ${desc(el)}`);
        }
        const txt = [...el.childNodes].filter(n => n.nodeType===3 && n.textContent.trim()).map(n=>n.textContent).join('').trim();
        if (txt) {
          const fs = parseFloat(cs.fontSize);
          if (fs < 15) out.small_fonts[fs] = (out.small_fonts[fs]||0) + 1;
          if (cs.color === ORANGE && /^[−\-–]\s?\d/.test(txt)) add('error','orange-negative',`負數用了橘色（虧損一律灰）${desc(el)}`);
        }
      });
    }
    if (!isCover && foot && maxBottom > footTop - 14) add('error','foot-collision',`內容壓到頁尾（超出 ${Math.round(maxBottom-footTop+14)}px）：${worst?desc(worst):''}`);
    if (isCover) {
      const top = pg.querySelector('.top');
      if (inner && top && inner.getBoundingClientRect().top < top.getBoundingClientRect().bottom + 40) add('error','cover-collision','封面主標太高，撞到上方品牌列');
      if (inner && foot && inner.getBoundingClientRect().bottom > foot.getBoundingClientRect().top - 12) add('error','cover-collision','封面內容壓到封面頁尾');
    }
    if (!isCover && !isBack) {
      const gap = footTop - maxBottom;
      if (gap > 420) add('warn','whitespace',`下方留白 ${Math.round(gap)}px（約 ${Math.round(gap/1527*100)}% 頁高），補內容、放大圖表或併頁`);
    }
    pg.querySelectorAll('svg').forEach((svg, si) => {
      const boxes = [...svg.querySelectorAll('text')].map(t => ({t:t.textContent.trim(), b:t.getBoundingClientRect()})).filter(x=>x.t && x.b.width>0);
      for (let a=0; a<boxes.length; a++) for (let c=a+1; c<boxes.length; c++) {
        const A=boxes[a].b, B=boxes[c].b;
        const ox = Math.min(A.right,B.right)-Math.max(A.left,B.left), oy = Math.min(A.bottom,B.bottom)-Math.max(A.top,B.top);
        if (ox > 2 && oy > 2) { add('error','chart-label-overlap',`圖 ${si+1} 的文字互撞「${boxes[a].t}」×「${boxes[c].t}」`); return; }
      }
      const shapes = [...svg.querySelectorAll('rect,circle,path,polygon')].map(s => ({fill:getComputedStyle(s).fill, b:s.getBoundingClientRect()}));
      for (const t of svg.querySelectorAll('text')) {
        const tb = t.getBoundingClientRect(), fill = getComputedStyle(t).fill, cx = (tb.left+tb.right)/2, cy = (tb.top+tb.bottom)/2;
        const hit = shapes.find(s => s.fill === fill && s.b.width > 4 && s.b.height > 4 && cx > s.b.left && cx < s.b.right && cy > s.b.top && cy < s.b.bottom);
        if (hit) { add('error','chart-label-camouflage',`圖 ${si+1} 的標籤「${t.textContent.trim()}」跟底下的圖形同色，看不到`); break; }
      }
    });
    for (const k of Object.keys(out.small_fonts)) add('warn','small-font',`${out.small_fonts[k]} 處字級 ${k}px（< 15px，手機上看不清）`);
    out.content_bottom = Math.round(maxBottom - r.top);
    res.pages.push(out);
  });
  return res;
}
"""


def sync_assets(dest_dir: Path):
    dest = dest_dir / "assets"
    dest.mkdir(exist_ok=True)
    for sub in ["fonts", "img"]:
        (dest / sub).mkdir(exist_ok=True)
        for f in (ASSETS_SRC / sub).iterdir():
            tgt = dest / sub / f.name
            if not tgt.exists() or tgt.stat().st_size != f.stat().st_size:
                shutil.copy2(f, tgt)
    shutil.copy2(ASSETS_SRC / "report.css", dest / "report.css")


def chromium_candidates():
    names = ["chromium", "chromium-browser", "google-chrome", "google-chrome-stable", "chrome", "headless_shell"]
    found = [shutil.which(n) for n in names]
    home = Path.home()
    for pat in [str(home / ".cache/ms-playwright/chromium*/chrome-linux*/chrome"),
                str(home / ".cache/ms-playwright/chromium_headless_shell*/chrome-*/headless_shell"),
                "/root/.cache/ms-playwright/chromium*/chrome-linux*/chrome",
                "/root/.cache/ms-playwright/chromium_headless_shell*/chrome-*/headless_shell",
                "/ms-playwright/chromium*/chrome-linux*/chrome",
                "/opt/google/chrome/chrome", "/usr/lib/chromium/chromium"]:
        found += sorted(glob.glob(pat), reverse=True)
    seen, out = set(), []
    for f in found:
        if f and f not in seen and os.access(f, os.X_OK):
            seen.add(f)
            out.append(f)
    return out


def import_playwright(allow_install=True):
    try:
        from playwright.sync_api import sync_playwright  # noqa: F401
        return True
    except ImportError:
        pass
    if not allow_install:
        return False
    print("[render] 沒有 python playwright，嘗試 pip install playwright …", file=sys.stderr)
    r = subprocess.run([sys.executable, "-m", "pip", "install", "-q", "playwright"], capture_output=True, text=True)
    if r.returncode != 0:
        r = subprocess.run([sys.executable, "-m", "pip", "install", "-q", "--break-system-packages", "playwright"], capture_output=True, text=True)
    try:
        from playwright.sync_api import sync_playwright  # noqa: F401
        return True
    except ImportError:
        return False


def launch(p, allow_install=True):
    errs = []
    try:
        return p.chromium.launch(args=["--font-render-hinting=none"]), "playwright-bundled"
    except Exception as e:  # noqa: BLE001
        errs.append(str(e).splitlines()[0])
    for exe in chromium_candidates():
        try:
            return p.chromium.launch(executable_path=exe, args=["--font-render-hinting=none"]), exe
        except Exception as e:  # noqa: BLE001
            errs.append(f"{exe}: {str(e).splitlines()[0]}")
    if not allow_install:
        raise RuntimeError("Chromium 無法啟動：" + " | ".join(errs[-3:]))
    print("[render] 找不到可用的 Chromium，嘗試 playwright install chromium …", file=sys.stderr)
    subprocess.run([sys.executable, "-m", "playwright", "install", "chromium"], capture_output=True, text=True)
    try:
        return p.chromium.launch(args=["--font-render-hinting=none"]), "playwright-installed"
    except Exception as e:  # noqa: BLE001
        errs.append(str(e).splitlines()[0])
    raise RuntimeError("Chromium 無法啟動：" + " | ".join(errs[-3:]))


def pdf_text(pdf_path: Path, allow_install=True):
    try:
        from pypdf import PdfReader
    except ImportError:
        if not allow_install:
            return None
        try:
            subprocess.run([sys.executable, "-m", "pip", "install", "-q", "pypdf"], capture_output=True)
            from pypdf import PdfReader
        except Exception:  # noqa: BLE001
            return None
    try:
        return [pg.extract_text() or "" for pg in PdfReader(str(pdf_path)).pages]
    except Exception:  # noqa: BLE001
        return None


def contact_sheet(previews, out_path: Path, cols=4):
    from PIL import Image
    thumbs = [Image.open(p).convert("RGB") for p in previews]
    w, h = 360, int(360 * PAGE_H / PAGE_W)
    thumbs = [t.resize((w, h)) for t in thumbs]
    rows = (len(thumbs) + cols - 1) // cols
    sheet = Image.new("RGB", (cols * w + (cols + 1) * 16, rows * h + (rows + 1) * 16), (85, 85, 85))
    for i, t in enumerate(thumbs):
        sheet.paste(t, (16 + (i % cols) * (w + 16), 16 + (i // cols) * (h + 16)))
    sheet.save(out_path, quality=85)


def render_weasy(html_path: Path, pdf_path: Path, allow_install=True):
    try:
        import weasyprint  # noqa: F401
    except ImportError:
        if not allow_install:
            raise RuntimeError("WeasyPrint 未安裝；--no-install 不會安裝套件")
        subprocess.run([sys.executable, "-m", "pip", "install", "-q", "weasyprint"], capture_output=True)
    import weasyprint
    css = weasyprint.CSS(string=".wm{display:none}")
    weasyprint.HTML(filename=str(html_path)).write_pdf(str(pdf_path), stylesheets=[css])


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("html")
    ap.add_argument("--out", help="輸出資料夾（預設 report.html 旁的 exports/）")
    ap.add_argument("--name", help="PDF 檔名，例：日月光投控-3711-個股完整研究.pdf")
    ap.add_argument("--expect-pages", type=int)
    ap.add_argument("--png", action="store_true", help="另出 2x PNG（社群用）")
    ap.add_argument("--contact", action="store_true", help="另出縮圖總覽 contact.jpg")
    ap.add_argument("--raster-pdf", action="store_true", help="另出整頁圖片版 PDF（舊版做法，檔案大）")
    ap.add_argument("--smallcap", type=float, default=qa_report.SMALLCAP_YI, help="小市值防火牆門檻（億元）")
    ap.add_argument("--no-install", action="store_true", help="只用既有套件與瀏覽器，不執行安裝")
    ap.add_argument("--engine", choices=["auto", "chromium", "weasyprint"], default="auto")
    a = ap.parse_args()

    html_path = Path(a.html).resolve()
    out = Path(a.out).resolve() if a.out else html_path.parent / "exports"
    out.mkdir(parents=True, exist_ok=True)
    prev_dir = out / "preview"
    prev_dir.mkdir(exist_ok=True)
    for old in prev_dir.glob("page-*.jpg"):
        old.unlink()
    pdf_name = a.name or (html_path.stem + ".pdf")
    pdf_path = out / pdf_name
    sync_assets(html_path.parent)

    qa = {"html": str(html_path), "pdf": str(pdf_path), "engine": None, "errors": [], "warnings": [], "pages": []}
    e, w = qa_report.lint_html(html_path, a.smallcap)
    qa["errors"] += e
    qa["warnings"] += w

    stack = ExitStack()
    browser = None
    if a.engine != "weasyprint" and import_playwright(allow_install=not a.no_install):
        from playwright.sync_api import sync_playwright
        try:
            p = stack.enter_context(sync_playwright())
            browser, qa["engine"] = launch(p, allow_install=not a.no_install)
        except Exception as exc:  # Chromium unavailable also needs the PDF fallback.
            stack.close()
            qa["warnings"].append(f"Chromium 啟動失敗：{str(exc)[:240]}")
    if browser is None and a.engine == "chromium":
        qa["errors"].append("指定 Chromium，但沒有可用的 Chromium")
    try:
        if browser is not None:
            page = browser.new_page(viewport={"width": PAGE_W, "height": PAGE_H}, device_scale_factor=1)
            page.goto(html_path.as_uri())
            page.evaluate("() => document.fonts.ready")
            page.wait_for_timeout(600)
            lay = page.evaluate(LAYOUT_JS)
            for fam, ok in lay["fonts"].items():
                if not ok:
                    qa["errors"].append(f"字型「{fam}」沒有載入（檢查 assets/fonts/ 與 report.css 是否在 report.html 旁）")
            for pg in lay["pages"]:
                for iss in pg["issues"]:
                    (qa["errors"] if iss["level"] == "error" else qa["warnings"]).append(f"第 {pg['index']} 頁［{iss['type']}］{iss['msg']}")
                qa["pages"].append({k: pg[k] for k in ("index", "slot", "content_bottom")})
            n = len(lay["pages"])
            if a.expect_pages and n != a.expect_pages:
                qa["errors"].append(f"頁數 {n}，預期 {a.expect_pages}")
            els = page.query_selector_all(".page")
            els = [el for el in els if el.evaluate("e => !e.parentElement.closest('.page')")]
            previews = []
            for i, el in enumerate(els, 1):
                pth = prev_dir / f"page-{i:02d}.jpg"
                el.screenshot(path=str(pth), type="jpeg", quality=88)
                previews.append(pth)
            page.emulate_media(media="print")
            page.pdf(path=str(pdf_path), width=f"{PAGE_W}px", height=f"{PAGE_H}px", print_background=True,
                     prefer_css_page_size=True, margin={"top": "0", "right": "0", "bottom": "0", "left": "0"})
            page.emulate_media(media="screen")
            if a.png or a.raster_pdf:
                hi = browser.new_page(viewport={"width": PAGE_W, "height": PAGE_H}, device_scale_factor=2)
                hi.goto(html_path.as_uri())
                hi.evaluate("() => document.fonts.ready")
                hi.wait_for_timeout(600)
                hels = [el for el in hi.query_selector_all(".page") if el.evaluate("e => !e.parentElement.closest('.page')")]
                pngs = []
                for i, el in enumerate(hels, 1):
                    pth = out / f"page-{i:02d}.png"
                    el.screenshot(path=str(pth))
                    pngs.append(pth)
                if a.raster_pdf:
                    from PIL import Image
                    ims = [Image.open(x).convert("RGB") for x in pngs]
                    ims[0].save(out / (Path(pdf_name).stem + "-圖片版.pdf"), save_all=True, append_images=ims[1:], resolution=144)
            if a.contact and previews:
                contact_sheet(previews, out / "contact.jpg")
        elif a.engine != "chromium":
            qa["engine"] = "weasyprint（降級）"
            qa["warnings"].append("WeasyPrint 降級：只輸出 PDF，版面量測、preview、PNG、contact 與圖片版 PDF 未執行；須另檢視 PDF 每頁")
            if a.png or a.contact or a.raster_pdf:
                qa["errors"].append("WeasyPrint 不提供請求的圖片成品；不可宣稱 PNG／contact／圖片版 PDF 已交付")
            render_weasy(html_path, pdf_path, allow_install=not a.no_install)
    except Exception as exc:
        qa["errors"].append(f"輸出失敗：{type(exc).__name__}: {str(exc)[:300]}")
    finally:
        if browser is not None:
            browser.close()
        stack.close()

    texts = pdf_text(pdf_path, allow_install=not a.no_install) if pdf_path.exists() else None
    if texts is None:
        qa["warnings"].append("無法抽取 PDF 文字（pypdf 不可用），PDF 層的字樣掃描未執行")
    else:
        joined = "\n".join(texts)
        for m in qa_report.LLM_RE.finditer(joined):
            qa["errors"].append(f"PDF 文字層出現模型／審查字樣「{m.group(0)}」")
        for m in qa_report.PLACEHOLDER_RE.finditer(joined):
            qa["errors"].append(f"PDF 文字層殘留佔位符「{m.group(0)[:30]}」")
        qa["pdf_pages"] = len(texts)
        if not texts or not any(t.strip() for t in texts):
            qa["errors"].append("PDF 沒有可抽取的文字，向量文字交付未通過")
        if a.expect_pages and len(texts) != a.expect_pages:
            qa["errors"].append(f"PDF 頁數 {len(texts)}，預期 {a.expect_pages}")
        (out / "report-text.txt").write_text(joined, encoding="utf-8")

    if texts is None and a.expect_pages:
        qa["errors"].append("無法驗證 PDF 頁數（需安裝 pypdf）")

    # 字型子集外的字：Chromium 會改用系統字型補，可能變成方塊或字形不一致
    charset_file = ASSETS_SRC / "fonts" / "charset.txt"
    if charset_file.exists():
        covered = set(charset_file.read_text(encoding="utf-8"))
        text = qa_report._strip_tags(html_path.read_text(encoding="utf-8"))
        missing = sorted({c for c in text if ord(c) > 0x2E7F and c not in covered and not c.isspace()})
        if missing:
            qa["warnings"].append(f"這些字不在內建字型裡，會用系統字型代替，請在 preview 確認沒有變方塊：{''.join(missing[:60])}")

    qa["errors"] = list(dict.fromkeys(qa["errors"]))
    qa["warnings"] = list(dict.fromkeys(qa["warnings"]))
    (out / "render-qa.json").write_text(json.dumps(qa, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"engine：{qa['engine']}")
    print(f"PDF：{pdf_path}（{pdf_path.stat().st_size/1e6:.1f} MB）" if pdf_path.exists() else "PDF：未產出")
    print(f"preview：{prev_dir}")
    print(f"error {len(qa['errors'])}／warn {len(qa['warnings'])}（明細 {out/'render-qa.json'}）")
    for x in qa["errors"][:40]:
        print("  ✗", x)
    for x in qa["warnings"][:25]:
        print("  △", x)
    return 1 if qa["errors"] else 0


if __name__ == "__main__":
    sys.exit(main())
