#!/usr/bin/env python3
"""
Automated Playwright verification + PDF & AI DM Markdown builder for
Chadwick VonBroson's Solo 2014 D&D 5e Character Sheet.

Usage:
    python3 scripts/verify_and_build.py
"""
import re
from pathlib import Path
from playwright.sync_api import sync_playwright

REPO_DIR = Path(__file__).resolve().parent.parent
HTML_PATH = REPO_DIR / "index.html"
PDF_PATH = REPO_DIR / "Chadwick_VonBroson_Solo_Sheet.pdf"
MD_PATH = REPO_DIR / "chadwick_vonbroson_solo_llm.md"

html_text = HTML_PATH.read_text(encoding="utf-8")

# 1. Zero external CDN/network URLs (allow xmlns="http://www.w3.org/2000/svg")
ext_urls = [u for u in re.findall(r"https?://[^\s'\"<>]+", html_text) if "w3.org/2000/svg" not in u]
assert not ext_urls, f"External runtime URLs found: {ext_urls}"

# 2. 100% Spoiler Scrub & Zero 2024/5.5e Rules
for forbidden in ["Spyder-Fiend", "Vaati", "2e dungeon traps", "Weapon Mastery", "2024 PHB"]:
    assert forbidden.lower() not in html_text.lower(), f"Forbidden spoiler/2024 string found: {forbidden}"
print("[PASS] Zero external URLs, zero spoilers, zero 2024 mechanics")

errs, net_errs = [], []

with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport={"width": 1440, "height": 1100})
    page.on("console", lambda msg: errs.append(f"CONSOLE {msg.type}: {msg.text}") if msg.type == "error" else None)
    page.on("pageerror", lambda exc: errs.append(f"PAGEERROR: {exc}"))
    page.on("requestfailed", lambda req: net_errs.append(f"NETFAIL: {req.url} {req.failure}"))

    page.goto(f"file://{HTML_PATH}", wait_until="networkidle")

    # Static + Runtime check for ALL data-ck & {{key|label}} glossary keys
    gloss_keys = set(page.evaluate("() => Object.keys(window.__CHADWICK_APP__.buildDynamicGlossary())"))
    brace_keys = set(k.lower() for k in re.findall(r"\{\{([a-z0-9-]+)\|", html_text, re.I))
    dom_keys = set(page.evaluate("() => Array.from(document.querySelectorAll('[data-ck]')).map(e => e.dataset.ck)"))
    missing_brace = brace_keys - gloss_keys
    missing_dom = dom_keys - gloss_keys
    assert not missing_brace, f"Missing brace glossary keys: {missing_brace}"
    assert not missing_dom, f"Missing DOM glossary keys: {missing_dom}"
    print(f"[PASS] Glossary integrity verified ({len(gloss_keys)} keys, 0 missing)")

    # Personal identity & defaults
    f1 = page.evaluate("""() => ({
      charName: document.getElementById('inpCharName').value,
      player: document.getElementById('inpPlayerName').value,
      align: document.getElementById('inpAlignment').value,
      bodyWt: document.getElementById('inpBodyWt').value,
      detWt: document.getElementById('detWeight').value,
      detWtPh: document.getElementById('detWeight').placeholder,
      age: document.getElementById('detAge').value,
      height: document.getElementById('detHeight').value,
      eyes: document.getElementById('detEyes').value,
      skin: document.getElementById('detSkin').value,
      hair: document.getElementById('detHair').value,
      speed: document.getElementById('inpSpeed').value,
      ac: document.getElementById('svgAcNum').textContent,
      attune: document.getElementById('hdrAttuneBadge').textContent,
      passPerc: document.getElementById('boxPassivePerc').textContent,
      totalGp: document.getElementById('valTotalGp').textContent,
      coinWt: document.getElementById('valCoinWt').textContent,
      topBarH: document.querySelector('.top-bar').offsetHeight
    })""")
    assert f1["charName"] == "Chadwick VonBroson"
    assert f1["player"] == "Charlie"
    assert f1["align"] == "Chaotic Good"
    assert f1["bodyWt"] == "190"
    assert f1["detWt"] == "190 lb (266 lb w/ gear)"
    assert "190" in f1["detWtPh"]
    assert f1["age"] == "38" and f1["height"] == "5'11\"" and f1["eyes"] == "Green Hazel"
    assert f1["skin"] == "Sun Kissed Bronze Tan" and f1["hair"] == "Dirty Blonde"
    assert f1["speed"] == "30' · Fly 30'"
    assert f1["ac"] == "21" and f1["attune"] == "3/3" and f1["passPerc"] == "24"
    assert f1["totalGp"] == "1,525" and f1["coinWt"] == "3.5"
    assert f1["topBarH"] <= 46, f"Top bar wrapped: {f1['topBarH']}px"
    print("[PASS] Personal identity, placeholders, and single-row Top Bar verified")

    # Armor Card, Feats Card, Shadow-Step Boots & Movement Stances
    assert page.locator("#armorLoadoutCard").is_visible()
    assert page.locator("#featsCard").is_visible()
    assert page.locator("#flightLoadCard svg").count() >= 1
    assert "Shadow-Step Boots" in page.locator("#flightLoadCard").inner_text()

    page.click('[data-move-mode="foot"]')
    assert "On Foot" in page.locator("#inpSpeed").input_value()
    page.click('[data-move-mode="pegasus"]')
    assert "Pegasus Fly 90'" in page.locator("#inpSpeed").input_value()
    page.click('[data-move-mode="boots"]')
    assert page.locator("#inpSpeed").input_value() == "30' · Fly 30'"
    print("[PASS] Armor Card, Feats Card, Shadow-Step Boots & Movement Stances verified")

    # Lock-Safe CK3 Tooltip Test
    page.click('#armorLoadoutCard span.ck-term[data-ck="serpent-scale"]')
    assert page.locator(".ck-tip.ck-locked").count() == 1
    locked_title = page.locator(".ck-tip.ck-locked .font-wotc").first.text_content()
    assert "Serpent Scale" in locked_title
    page.hover('#armorLoadoutCard span.ck-term[data-ck="cloak-displacement"]')
    page.wait_for_timeout(350)
    assert page.locator(".ck-tip.ck-locked .font-wotc").first.text_content() == locked_title
    page.keyboard.press("Escape")
    assert page.locator(".ck-tip").count() == 0
    print("[PASS] Lock-Safe CK3 Tooltip & Escape close verified")

    # Shield Doffing & Dynamic AC / Pass Perc / Init
    page.click("#togShieldHeld")
    assert page.locator("#svgAcNum").text_content() == "19"
    assert page.locator("#boxPassivePerc").text_content() == "19"
    assert page.locator("#lblInitMode").text_content() == "1d20 NORM"
    page.click("#togShieldHeld")
    assert page.locator("#svgAcNum").text_content() == "21"
    assert page.locator("#boxPassivePerc").text_content() == "24"
    print("[PASS] Dynamic Armor/Shield AC, Perception & Initiative verified")

    # Lv 7 -> 17 Progression & Dynamic CON -> HP
    page.click('[data-page="p2"]')
    page.click('[data-apply-lv="11"]')
    assert "Student of War" in page.locator("#featuresList").inner_text()
    page.click('[data-apply-lv="13"]')
    assert page.locator("#boxPassivePerc").text_content() == "28"
    page.click('[data-apply-lv="14"]')
    assert "Alert" in page.locator("#featsBoxList").inner_text()
    page.click('[data-apply-lv="15"]')
    assert "24 Deception" in page.evaluate("() => window.__CHADWICK_APP__.buildDynamicGlossary()['reliable-talent'].raw")
    page.click('[data-apply-lv="17"]')
    assert page.locator("#inpMaxHp").input_value() == "208"
    assert "Elegant Maneuver" in page.locator("#featuresList").inner_text()
    page.click('[data-page="p1"]')
    page.click('[data-cond="surprised"]')
    assert page.locator('[data-cond="surprised"]').get_attribute("aria-pressed") == "false"
    page.click('[data-page="p2"]')
    page.click('[data-apply-lv="7"]')
    page.click('[data-page="p1"]')
    page.fill('[data-inp-ab="CON"]', "16")
    page.dispatch_event('[data-inp-ab="CON"]', "change")
    assert page.locator("#inpMaxHp").input_value() == "77"
    assert page.locator("#btnPadHd").text_content() == "HD d8+3"
    page.fill('[data-inp-ab="CON"]', "14")
    page.dispatch_event('[data-inp-ab="CON"]', "change")
    assert page.locator("#inpMaxHp").input_value() == "70"
    print("[PASS] Lv 7->17 Progression & Dynamic CON->HP verified")

    # Full CRUD & Multi-Dice Custom Attack Formula
    page.click("#btnAddFeat")
    page.fill('#editForm [name="name"]', "Mobile (Test)")
    page.fill('#editForm [name="desc"]', "+10 ft speed")
    page.click('#editForm [type="submit"]')
    assert "Mobile (Test)" in page.locator("#featsBoxList").inner_text()
    page.locator("#featsBoxList [data-del-feat]").last.click()
    assert "Mobile (Test)" not in page.locator("#featsBoxList").inner_text()

    page.click("#btnAddAttack")
    page.fill('#editForm [name="name"]', "Flame Tongue Test")
    page.fill('#editForm [name="dmg"]', "1d8+4 + 2d6")
    page.click('#editForm [type="submit"]')
    last_atk_idx = page.locator("[data-atk-dmg]").count() - 1
    page.click(f'[data-atk-dmg="{last_atk_idx}"]')
    custom_det = page.locator("#rollDetail").inner_text()
    assert "1d8[" in custom_det and "2d6[" in custom_det and "+ 4" in custom_det
    page.locator("[data-del-atk]").last.click()
    print("[PASS] Full List CRUD & Multi-Dice Custom Formula verified")

    # 2014 RAW Rules Matrix
    assert "+3d6" not in page.locator('[data-atk-dmg="4"]').text_content()
    page.click('[data-tstate-toggle="ally-5ft"]')
    assert "+3d6" in page.locator('[data-atk-dmg="4"]').text_content()
    page.click('[data-tstate-toggle="ally-5ft"]')

    page.click("#btnCritMode")
    page.click('[data-atk-dmg="2"]')
    oa_crit_det = page.locator("#rollDetail").inner_text()
    assert "2d8" in oa_crit_det and "6d6" in oa_crit_det and "BB Move (no crit)" in oa_crit_det and "4d8[" not in oa_crit_det

    page.click('[data-cond="poisoned"]')
    page.click("#btnClockwork")
    page.click('[data-atk-hit="0"]')
    assert "Disadv: SA blocked" in page.locator("#rollDetail").inner_text()
    page.click("#btnDockDmg")
    assert "SA" not in page.locator("#rollDetail").inner_text()
    page.click('[data-cond="poisoned"]')

    page.click('[data-cond="grappled"]')
    assert page.locator("#hudCloak").text_content() == "Cloak OFF"
    page.click('[data-cond="grappled"]')
    page.click("#btnNewTurn")
    assert page.locator("#hudCloak").text_content() == "Cloak ON"

    page.click('[data-cond="petrified"]')
    assert "PETRIFIED" in page.locator("#broomStatusBadge").text_content()
    page.click('[data-cond="petrified"]')

    page.click('[data-state-toggle="underwater"]')
    assert "▼" in page.locator('[data-atk-hit="0"]').text_content()
    assert "▼" not in page.locator('[data-atk-hit="5"]').text_content()
    page.click('[data-state-toggle="oil-fom"]')
    assert "▼" not in page.locator('[data-atk-hit="0"]').text_content()
    page.click('[data-cond="restrained"]')
    assert page.locator('[data-cond="restrained"]').get_attribute("aria-pressed") == "false"
    page.click('[data-state-toggle="oil-fom"]')
    page.click('[data-state-toggle="underwater"]')

    page.select_option("#selConc", "pass-without-trace")
    assert "+21" in page.locator('[data-ck-skill="Stealth"]').text_content()
    page.select_option("#selConc", "none")

    page.click('[data-roll-mode="adv"]')
    page.click('[data-atk-hit="0"]')
    assert "3d20↑" in page.locator("#rollDetail").inner_text()
    page.click('[data-roll-sk="0"]')
    assert "2d20↑" in page.locator("#rollDetail").inner_text()
    page.click("#btnTogglePegasus")
    page.click("#btnPegDexSave")
    assert "1d20" in page.locator("#rollDetail").inner_text()
    page.click("#btnTogglePegasus")
    page.click('[data-roll-mode="normal"]')

    page.click('[data-roll-mode="disadv"]')
    page.click('[data-atk-hit="0"]')
    page.click("#btnRollLucky")
    assert "3-Die Lucky Choice" in page.locator("#rollDetail").inner_text()
    page.click('[data-roll-mode="normal"]')
    print("[PASS] 2014 RAW Rules Matrix verified")

    # Reset cleanly before Contrast, Overflow, MD & PDF generation
    page.click("#btnOpenSettings")
    page.click("#btnResetSheet")
    page.click("#btnResetSheet")
    page.evaluate("() => document.getElementById('statusToast').classList.add('hidden')")
    if page.locator("#rollDock").is_visible():
        page.click("#btnCloseRoll")

    # Instant Dark & Light Mode contrast check
    page.click("#btnTheme")
    for k in ["STR", "CON", "INT", "WIS"]:
        rgb = page.evaluate(f"""() => getComputedStyle(document.querySelector('[data-roll-ab="{k}"]')).color""")
        assert int(re.search(r"rgb\((\d+)", rgb).group(1)) > 200, f"Dark mode {k} too dim: {rgb}"
    page.click("#btnTheme")
    light_str = page.evaluate("""() => getComputedStyle(document.querySelector('[data-roll-ab="STR"]')).color""")
    assert int(re.search(r"rgb\((\d+)", light_str).group(1)) < 60, f"Light mode STR too faint: {light_str}"
    print("[PASS] Light & Dark Mode instant contrast verified")

    # Desktop & Mobile horizontal overflow
    assert not page.evaluate("() => document.documentElement.scrollWidth > window.innerWidth"), "Desktop horizontal overflow!"
    page.set_viewport_size({"width": 390, "height": 844})
    assert not page.evaluate("() => document.documentElement.scrollWidth > window.innerWidth"), "Mobile horizontal overflow!"
    page.set_viewport_size({"width": 1440, "height": 1100})

    # Rebuild AI DM Markdown directly from Export Modal (#txtLlmPreview)
    md_out = page.evaluate("""() => {
      document.getElementById('btnOpenExport').click();
      const v = document.getElementById('txtLlmPreview').value;
      document.getElementById('btnCloseExport').click();
      return v;
    }""")
    MD_PATH.write_text(md_out, encoding="utf-8")
    for req_phrase in ["Charlie", "Chaotic Good", "Shadow-Step Boots", "Elven Accuracy", "War Caster", "Necrotic Resistance", "0 V/S/M components", "Controlled Mount", "Lv 17"]:
        assert req_phrase in md_out, f"Missing from AI DM Markdown: {req_phrase}"
    print(f"[PASS] Rebuilt {MD_PATH.name} ({len(md_out)} bytes)")

    # Rebuild crisp 4-page US Letter PDF
    page.evaluate("() => window.dispatchEvent(new Event('beforeprint'))")
    page.pdf(
        path=str(PDF_PATH),
        format="Letter",
        print_background=True,
        margin={"top": "0.22in", "right": "0.22in", "bottom": "0.22in", "left": "0.22in"}
    )
    browser.close()

pdf_pages = len(re.findall(rb"/Type\s*/Page\b", PDF_PATH.read_bytes()))
assert 4 <= pdf_pages <= 5, f"PDF page count {pdf_pages} out of 4-5 page target!"
print(f"[PASS] Rebuilt {PDF_PATH.name} ({PDF_PATH.stat().st_size} bytes, {pdf_pages} pages)")

assert not errs, f"JS/Console errors: {errs}"
assert not net_errs, f"Network errors: {net_errs}"
print("ALL CHECKS PASSED WITH ZERO ERRORS!")
