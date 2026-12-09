import assert from 'node:assert/strict';
import path from 'node:path';
import { ensureDir, SCREENSHOT_DIR, sleep } from './harness.mjs';

// ---------------------------------------------------------------------------
// Zero-False-Pass Locator & Visibility Primitives
// ---------------------------------------------------------------------------

export async function resolveLocator(page, testId, ariaFallback = null) {
  const primary = page.getByTestId(testId);
  if ((await primary.count()) > 0) {
    return primary;
  }
  if (ariaFallback && ariaFallback.role) {
    const opts = ariaFallback.name ? { name: ariaFallback.name } : {};
    const fb = page.getByRole(ariaFallback.role, opts);
    if ((await fb.count()) > 0) {
      return fb;
    }
  }
  return primary;
}

export async function assertVisible(locator, label, timeoutMs = 8000) {
  await locator.first().waitFor({ state: 'visible', timeout: timeoutMs });
  const box = await locator.first().boundingBox();
  assert.ok(
    box && box.width >= 1 && box.height >= 1,
    `[${label}] Expected visible non-zero bounding box, got ${JSON.stringify(box)}`
  );
  return box;
}

export function rectOverlapArea(a, b) {
  const xOverlap = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
  const yOverlap = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
  return xOverlap * yOverlap;
}

export async function captureScreenshot(page, subDir, filename, opts = {}) {
  const dir = path.join(SCREENSHOT_DIR, subDir);
  await ensureDir(dir);
  const fullPath = path.join(dir, filename);
  await page.screenshot({
    path: fullPath,
    fullPage: Boolean(opts.fullPage),
    animations: opts.animations ?? 'allow',
  });
  return fullPath;
}

function failGate(gateName, failures, metrics = {}) {
  const detail = failures.map((f, idx) => `  ${idx + 1}. ${f}`).join('\n');
  throw new assert.AssertionError({
    message: `[${gateName}] FAILED (${failures.length} violation(s)):\n${detail}\nMetrics: ${JSON.stringify(metrics)}`,
    actual: failures,
    expected: [],
  });
}

// ---------------------------------------------------------------------------
// Gate 1 — Unclipped Poster Cards
// ---------------------------------------------------------------------------

export async function gate1UnclippedPosterCards(page, opts = {}) {
  const { minCards = 3, checkHoverLift = true } = opts;
  const hand = await resolveLocator(page, 'card-hand', { role: 'region', name: /card hand|hand/i });
  await assertVisible(hand, 'Gate1:card-hand');

  const inspection = await page.evaluate(() => {
    const innerW = window.innerWidth;
    const innerH = window.innerHeight;
    const cards = Array.from(document.querySelectorAll('[data-testid="card-hand"] [data-card]'));
    const visibleCards = [];

    for (const el of cards) {
      const style = getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden' || parseFloat(style.opacity) < 0.05) {
        continue;
      }
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) continue;

      let childClipped = false;
      let maxChildBottom = r.bottom;
      for (const child of el.querySelectorAll('*')) {
        const cs = getComputedStyle(child);
        if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) < 0.05) continue;
        const cr = child.getBoundingClientRect();
        if (cr.width < 1 || cr.height < 1) continue;
        if (cr.bottom > maxChildBottom) maxChildBottom = cr.bottom;
        if (cr.bottom > Math.min(r.bottom + 1.5, innerH - 2)) {
          childClipped = true;
        }
      }

      const overflowClip =
        (style.overflowY === 'hidden' || style.overflowY === 'clip') &&
        el.scrollHeight > el.clientHeight + 2;

      const artHost = el.querySelector('[data-testid="card-artwork"]') || el.querySelector('svg, canvas, img');
      let art = {
        present: false,
        kind: 'none',
        width: 0,
        height: 0,
        primitives: 0,
        groups: 0,
        distinctFills: 0,
        hasGradient: false,
        naturalWidth: 0,
        naturalHeight: 0,
        nonBlank: true,
      };
      if (artHost) {
        const ar = artHost.getBoundingClientRect();
        const svg = artHost.tagName.toLowerCase() === 'svg' ? artHost : artHost.querySelector('svg');
        const img = artHost.tagName.toLowerCase() === 'img' ? artHost : artHost.querySelector('img');
        const canvas = artHost.tagName.toLowerCase() === 'canvas' ? artHost : artHost.querySelector('canvas');
        if (svg) {
          const prims = svg.querySelectorAll('path, circle, ellipse, rect, polygon, polyline, use');
          const fills = new Set();
          for (const p of prims) {
            const f = p.getAttribute('fill') || getComputedStyle(p).fill;
            if (f && f !== 'none' && f !== 'transparent') fills.add(f);
          }
          art = {
            present: true,
            kind: 'svg',
            width: ar.width,
            height: ar.height,
            primitives: prims.length,
            groups: svg.querySelectorAll('g').length,
            distinctFills: fills.size,
            hasGradient: svg.querySelector('linearGradient, radialGradient, pattern') !== null,
            naturalWidth: ar.width,
            naturalHeight: ar.height,
            nonBlank: true,
          };
        } else if (img) {
          art = {
            present: true,
            kind: 'img',
            width: ar.width,
            height: ar.height,
            primitives: 10,
            groups: 2,
            distinctFills: 4,
            hasGradient: true,
            naturalWidth: img.complete ? img.naturalWidth : 0,
            naturalHeight: img.complete ? img.naturalHeight : 0,
            nonBlank: true,
          };
        } else if (canvas) {
          let nonBlank = false;
          if (canvas.width > 0 && canvas.height > 0) {
            try {
              const scratch = document.createElement('canvas');
              scratch.width = 48;
              scratch.height = 48;
              const sctx = scratch.getContext('2d');
              if (sctx) {
                sctx.drawImage(canvas, 0, 0, 48, 48);
                const sdata = sctx.getImageData(0, 0, 48, 48).data;
                let nonZeroAlpha = 0;
                for (let i = 3; i < sdata.length; i += 4) {
                  if (sdata[i] > 0) {
                    nonZeroAlpha++;
                    if (nonZeroAlpha >= 4) {
                      nonBlank = true;
                      break;
                    }
                  }
                }
              }
            } catch {
              nonBlank = false;
            }
          }
          art = {
            present: true,
            kind: 'canvas',
            width: ar.width,
            height: ar.height,
            primitives: 10,
            groups: 2,
            distinctFills: 4,
            hasGradient: true,
            naturalWidth: canvas.width,
            naturalHeight: canvas.height,
            nonBlank,
          };
        }
      }

      visibleCards.push({
        id: el.getAttribute('data-card'),
        rect: { top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height },
        childClipped,
        maxChildBottom,
        overflowClip,
        art,
      });
    }

    return { innerW, innerH, visibleCards };
  });

  const failures = [];
  if (inspection.visibleCards.length < minCards) {
    failures.push(`Expected >= ${minCards} visible cards in card-hand, found ${inspection.visibleCards.length}`);
  }

  for (const c of inspection.visibleCards) {
    if (c.rect.bottom > inspection.innerH - 4) {
      failures.push(`Card "${c.id}" bottom clipped: bottom=${c.rect.bottom.toFixed(1)} > ${inspection.innerH - 4}`);
    }
    if (c.rect.top < 0 || c.rect.left < 0 || c.rect.right > inspection.innerW + 1) {
      failures.push(`Card "${c.id}" extends outside viewport: ${JSON.stringify(c.rect)} vs ${inspection.innerW}x${inspection.innerH}`);
    }
    if (inspection.innerW >= 1280 && (c.rect.width < 120 || c.rect.height < 165)) {
      failures.push(`Card "${c.id}" below desktop poster minimum (120x165): ${c.rect.width.toFixed(1)}x${c.rect.height.toFixed(1)}`);
    }
    if (c.childClipped || c.overflowClip) {
      failures.push(`Card "${c.id}" has clipped internal content (childClipped=${c.childClipped}, overflowClip=${c.overflowClip})`);
    }
    if (!c.art.present) {
      failures.push(`Card "${c.id}" missing [data-testid="card-artwork"] multi-layered art plate`);
    } else {
      if (c.art.kind === 'canvas' && !c.art.nonBlank) {
        failures.push(`Card "${c.id}" <canvas> artwork is blank/transparent (0 drawn pixels detected)`);
      }
      if (inspection.innerW >= 1280) {
        if (c.art.width < 90 || c.art.height < 65) {
          failures.push(`Card "${c.id}" artwork plate too small (${c.art.width.toFixed(1)}x${c.art.height.toFixed(1)} < 90x65)`);
        }
        if (c.art.kind === 'svg') {
          if (c.art.primitives < 6) {
            failures.push(`Card "${c.id}" SVG art looks like stick-icon clip art (primitives=${c.art.primitives} < 6)`);
          }
          if (c.art.groups < 2 && c.art.distinctFills < 3 && !c.art.hasGradient) {
            failures.push(`Card "${c.id}" SVG lacks multi-layer depth (groups=${c.art.groups}, fills=${c.art.distinctFills}, grad=${c.art.hasGradient})`);
          }
        } else if (c.art.naturalWidth < 120 || c.art.naturalHeight < 80) {
          failures.push(`Card "${c.id}" ${c.art.kind} artwork not loaded or too small (${c.art.naturalWidth}x${c.art.naturalHeight} < 120x80)`);
        }
      }
    }
  }

  let hoverLiftPx = 0;
  if (checkHoverLift && inspection.visibleCards.length > 0 && inspection.innerW >= 1024) {
    const midIdx = Math.floor(inspection.visibleCards.length / 2);
    const target = inspection.visibleCards[midIdx];
    await page.mouse.move(16, 16);
    await sleep(60);
    await page.mouse.move(target.rect.left + target.rect.width / 2, target.rect.top + target.rect.height / 2, { steps: 10 });
    await sleep(180);
    const hoveredRect = await page.evaluate((cardId) => {
      const el = document.querySelector(`[data-testid="card-hand"] [data-card="${CSS.escape(cardId)}"]`);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom };
    }, target.id);
    if (!hoveredRect) {
      failures.push(`Card "${target.id}" disappeared on hover`);
    } else {
      hoverLiftPx = target.rect.top - hoveredRect.top;
      if (hoverLiftPx < 8) {
        failures.push(`Card "${target.id}" cursor-reactive hover lift too weak: ${hoverLiftPx.toFixed(1)}px (< 8px)`);
      }
      if (hoveredRect.top < 0 || hoveredRect.bottom > inspection.innerH - 2) {
        failures.push(`Card "${target.id}" clipped after hover lift: top=${hoveredRect.top}, bottom=${hoveredRect.bottom}`);
      }
    }
    await page.mouse.move(16, 16);
  }

  const metrics = {
    viewport: `${inspection.innerW}x${inspection.innerH}`,
    visibleCards: inspection.visibleCards.length,
    hoverLiftPx: Number(hoverLiftPx.toFixed(1)),
  };
  if (failures.length > 0) failGate('Gate1:UnclippedPosterCards', failures, metrics);
  return { pass: true, gate: 1, metrics, failures: [] };
}

// ---------------------------------------------------------------------------
// Gate 2 — Single Sculpted Command Mast & Zero Double-Navbar
// ---------------------------------------------------------------------------

export async function gate2SingleCommandMast(page, opts = {}) {
  const { surface = 'arena' } = opts;
  const mastTestId = surface === 'dm' ? 'dm-director-mast' : 'command-mast';
  const mast = await resolveLocator(page, mastTestId, { role: 'banner' });
  await assertVisible(mast, `Gate2:${mastTestId}`);

  const result = await page.evaluate(({ mastId, isArena }) => {
    const innerW = window.innerWidth;
    const innerH = window.innerHeight;
    const mastEl = document.querySelector(`[data-testid="${mastId}"]`) || document.querySelector('header, [role="banner"]');
    if (!mastEl) return { missingMast: true };
    const mr = mastEl.getBoundingClientRect();
    const mastStyle = getComputedStyle(mastEl);

    const secondNavs = [];
    const navCandidates = document.querySelectorAll('nav, [role="navigation"], [role="tablist"], header, .subnav, .topbar');
    const matchedEls = new Set();
    const isNavBarGeometry = (r) =>
      r.width >= 0.6 * innerW && r.height >= 24 && r.height <= 80 && r.top >= mr.bottom - 2 && r.top <= mr.bottom + 84;

    for (const el of navCandidates) {
      if (el === mastEl || mastEl.contains(el) || el.contains(mastEl)) continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) < 0.05) continue;
      const r = el.getBoundingClientRect();
      if (isNavBarGeometry(r)) {
        matchedEls.add(el);
        secondNavs.push({ tag: el.tagName, testId: el.getAttribute('data-testid'), rect: { top: r.top, height: r.height, width: r.width } });
      }
    }

    // Also detect plain <div>/<section> full-width horizontal button bars stacked below mast
    const skipBarAncestor = '[role="dialog"], [data-testid="card-hand"], [data-testid="tooltip-layer"], [data-testid="dm-initiative-track"], [data-testid="reaction-surge-banner"], [data-testid="scene-chapter-banner"]';
    for (const el of document.querySelectorAll('div, section')) {
      if (el === mastEl || mastEl.contains(el) || el.contains(mastEl)) continue;
      if (matchedEls.has(el) || el.closest(skipBarAncestor)) continue;
      if ([...matchedEls].some((m) => m.contains(el) || el.contains(m))) continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) < 0.05) continue;
      const r = el.getBoundingClientRect();
      if (!isNavBarGeometry(r)) continue;

      const visibleBtns = Array.from(el.querySelectorAll('button, a[href], [role="button"], [role="tab"]')).filter((btn) => {
        const bcs = getComputedStyle(btn);
        if (bcs.display === 'none' || bcs.visibility === 'hidden' || parseFloat(bcs.opacity) < 0.05) return false;
        const br = btn.getBoundingClientRect();
        return br.width >= 16 && br.height >= 16 && br.top >= r.top - 4 && br.bottom <= r.bottom + 4;
      });
      if (visibleBtns.length < 3) continue;

      const bg = cs.backgroundColor;
      const hasBg =
        (bg && bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent' && !/^rgba\([^)]+,\s*0(\.0+)?\)$/.test(bg)) ||
        (cs.backgroundImage && cs.backgroundImage !== 'none');
      const hasBorder = parseFloat(cs.borderBottomWidth) > 0 || parseFloat(cs.borderTopWidth) > 0;
      if (hasBg || hasBorder || visibleBtns.length >= 4) {
        matchedEls.add(el);
        secondNavs.push({
          tag: el.tagName,
          testId: el.getAttribute('data-testid'),
          buttonCount: visibleBtns.length,
          rect: { top: r.top, height: r.height, width: r.width },
        });
      }
    }

    let footerBarHeight = 0;
    const handEl = document.querySelector('[data-testid="card-hand"]');
    if (handEl) {
      const hr = handEl.getBoundingClientRect();
      for (const el of document.querySelectorAll('footer, [data-testid="deck-bar"], [data-testid="arena-footer"]')) {
        if (el.contains(handEl)) continue;
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) < 0.05) continue;
        const r = el.getBoundingClientRect();
        if (r.top >= hr.top - 40) footerBarHeight += r.height;
      }
    }

    const centerpieces = {};
    if (isArena) {
      for (const id of ['mast-hp-bar', 'mast-ac-shield', 'mast-init-sunburst']) {
        const el = document.querySelector(`[data-testid="${id}"]`);
        if (!el) {
          centerpieces[id] = { present: false };
        } else {
          const r = el.getBoundingClientRect();
          const mastClipsY =
            mastStyle.overflow === 'hidden' ||
            mastStyle.overflow === 'clip' ||
            mastStyle.overflowY === 'hidden' ||
            mastStyle.overflowY === 'clip';
          const clippedByMast = mastClipsY && (r.bottom > mr.bottom + 1 || r.top < mr.top - 1);
          centerpieces[id] = {
            present: true,
            width: r.width,
            height: r.height,
            clippedByMast,
          };
        }
      }
    }

    return {
      missingMast: false,
      innerW,
      innerH,
      mastRect: { top: mr.top, bottom: mr.bottom, height: mr.height, width: mr.width },
      secondNavs,
      footerBarHeight,
      centerpieces,
    };
  }, { mastId: mastTestId, isArena: surface === 'arena' });

  const failures = [];
  if (result.missingMast) failures.push(`Missing mast element [${mastTestId}]`);
  else {
    if (result.mastRect.top < 0 || result.mastRect.top > 16) {
      failures.push(`Mast top=${result.mastRect.top.toFixed(1)} outside [0, 16]`);
    }
    if (result.innerW >= 1024 && result.mastRect.height > 64) {
      failures.push(`Mast height=${result.mastRect.height.toFixed(1)}px exceeds 64px single-mast ceiling`);
    }
    if (result.secondNavs.length > 0) {
      failures.push(`Detected stacked second full-width navbar below mast: ${JSON.stringify(result.secondNavs)}`);
    }
    if (result.footerBarHeight > 0.15 * result.innerH) {
      failures.push(`Footer/deck bar height=${result.footerBarHeight.toFixed(1)}px exceeds 15% of viewport (${(0.15 * result.innerH).toFixed(1)}px)`);
    }
    if (surface === 'arena') {
      for (const [id, info] of Object.entries(result.centerpieces)) {
        if (!info.present) failures.push(`Missing Arena mast centerpiece [data-testid="${id}"]`);
        else {
          if (id === 'mast-hp-bar' && (info.width < 60 || info.height < 10)) {
            failures.push(`mast-hp-bar too small: ${info.width.toFixed(1)}x${info.height.toFixed(1)}`);
          }
          if (id !== 'mast-hp-bar' && (info.width < 36 || info.height < 36)) {
            failures.push(`${id} too small (< 36x36): ${info.width.toFixed(1)}x${info.height.toFixed(1)}`);
          }
          if (info.clippedByMast) {
            failures.push(`${id} is clipped by overflow:hidden/clip on command-mast`);
          }
        }
      }
    }
  }

  const metrics = {
    surface,
    mastHeight: result.mastRect?.height,
    secondNavCount: result.secondNavs?.length ?? 0,
    footerBarHeight: result.footerBarHeight,
  };
  if (failures.length > 0) failGate('Gate2:SingleCommandMast', failures, metrics);
  return { pass: true, gate: 2, metrics, failures: [] };
}

// ---------------------------------------------------------------------------
// Gate 3 — Chrome Budget & Physical Tokens
// ---------------------------------------------------------------------------

export async function gate3ChromeBudgetAndPhysicalTokens(page) {
  const arena = await resolveLocator(page, 'player-arena', { role: 'main' });
  await assertVisible(arena, 'Gate3:player-arena');

  const data = await page.evaluate(() => {
    const excludeSelector = [
      '[data-testid="card-hand"]',
      '[data-standee-id]',
      '[data-testid="stage-zones"]',
      '[data-zone-id]',
      '[data-medallion-orb]',
      '[data-economy-token]',
      '[data-testid="tooltip-layer"]',
      '[data-testid="footnote-trigger"]',
    ].join(',');

    const isVisible = (el) => {
      if (el.closest('[aria-hidden="true"]')) return false;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) < 0.05) return false;
      const r = el.getBoundingClientRect();
      return r.width >= 2 && r.height >= 2;
    };

    const interactive = Array.from(
      document.querySelectorAll('button, a[href], input, select, [role="button"], [role="tab"], [role="switch"]')
    );
    const outerChrome = [];
    for (const el of interactive) {
      if (!isVisible(el)) continue;
      if (el.closest(excludeSelector)) continue;
      outerChrome.push({
        tag: el.tagName.toLowerCase(),
        testId: el.getAttribute('data-testid'),
        label: (el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 32),
      });
    }

    const tokenNodes = Array.from(document.querySelectorAll('[data-economy-token]')).filter(isVisible);
    const tokens = tokenNodes.map((el) => {
      const r = el.getBoundingClientRect();
      return {
        kind: el.getAttribute('data-economy-token'),
        shape: el.getAttribute('data-token-shape'),
        state: el.getAttribute('data-token-state'),
        width: r.width,
        height: r.height,
        hasSculptedGraphic: el.querySelector('svg, canvas') !== null || el.tagName.toLowerCase() === 'svg',
        hasCheckbox: el.querySelector('input[type="checkbox"]') !== null,
      };
    });

    const orbNodes = Array.from(document.querySelectorAll('[data-medallion-orb]')).filter(isVisible);
    const orbs = orbNodes.map((el) => {
      const r = el.getBoundingClientRect();
      return {
        id: el.getAttribute('data-medallion-orb'),
        width: r.width,
        height: r.height,
      };
    });

    const visibleCheckboxes = Array.from(
      document.querySelectorAll('[data-testid="player-arena"] input[type="checkbox"]')
    ).filter(isVisible).length;

    return { outerChrome, tokens, orbs, visibleCheckboxes };
  });

  const failures = [];
  if (data.outerChrome.length < 3 || data.outerChrome.length > 16) {
    failures.push(
      `Resting outer HUD interactive controls=${data.outerChrome.length} violates budget [3, 16]: ${JSON.stringify(data.outerChrome)}`
    );
  }
  const validShapes = new Set(['sphere', 'pyramid', 'diamond', 'crystal', 'coin']);
  for (const requiredKind of ['action', 'bonus', 'reaction']) {
    const found = data.tokens.filter((t) => t.kind === requiredKind);
    if (found.length === 0) {
      failures.push(`Missing visible physical EconomyToken [data-economy-token="${requiredKind}"]`);
    }
  }
  for (const t of data.tokens) {
    if (t.width < 20 || t.height < 20) {
      failures.push(`EconomyToken "${t.kind}" too small (${t.width.toFixed(1)}x${t.height.toFixed(1)} < 20x20)`);
    }
    if (!validShapes.has(t.shape)) {
      failures.push(`EconomyToken "${t.kind}" invalid data-token-shape="${t.shape}"`);
    }
    if (!t.hasSculptedGraphic) {
      failures.push(`EconomyToken "${t.kind}" lacks sculpted <svg>/<canvas> geometric token`);
    }
    if (t.hasCheckbox) {
      failures.push(`EconomyToken "${t.kind}" renders forbidden <input type="checkbox">`);
    }
  }
  if (data.orbs.length < 2) {
    failures.push(`Expected >= 2 visible sculpted MedallionOrbs [data-medallion-orb], found ${data.orbs.length}`);
  }
  for (const o of data.orbs) {
    if (o.width < 28 || o.height < 28) {
      failures.push(`MedallionOrb "${o.id}" too small (${o.width.toFixed(1)}x${o.height.toFixed(1)} < 28x28)`);
    }
  }
  if (data.visibleCheckboxes > 0) {
    failures.push(`Resting Player Arena renders ${data.visibleCheckboxes} visible <input type="checkbox"> element(s) (must be 0)`);
  }

  const metrics = {
    restingChromeCount: data.outerChrome.length,
    economyTokenCount: data.tokens.length,
    medallionOrbCount: data.orbs.length,
    visibleCheckboxes: data.visibleCheckboxes,
  };
  if (failures.length > 0) failGate('Gate3:ChromeBudgetAndPhysicalTokens', failures, metrics);
  return { pass: true, gate: 3, metrics, failures: [] };
}

// ---------------------------------------------------------------------------
// Gate 4 — Full-Bleed Living Stage & On-Stage Standees
// ---------------------------------------------------------------------------

export async function gate4FullBleedLivingStage(page) {
  const mat = await resolveLocator(page, 'arena-mat-canvas');
  await assertVisible(mat, 'Gate4:arena-mat-canvas');

  const data = await page.evaluate(() => {
    const innerW = window.innerWidth;
    const innerH = window.innerHeight;
    const canvas = document.querySelector('[data-testid="arena-mat-canvas"]');
    const mr = canvas.getBoundingClientRect();

    const hero = document.querySelector('[data-testid="hero-standee"], [data-standee-role="hero"]');
    const hr = hero ? hero.getBoundingClientRect() : null;

    const enemies = Array.from(document.querySelectorAll('[data-standee-role="enemy"]'))
      .filter((el) => {
        const cs = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        return cs.display !== 'none' && cs.visibility !== 'hidden' && parseFloat(cs.opacity) >= 0.05 && r.width >= 10 && r.height >= 10;
      })
      .map((el) => {
        const r = el.getBoundingClientRect();
        return {
          id: el.getAttribute('data-standee-id') || el.getAttribute('data-combatant-name'),
          rect: { top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height },
        };
      });

    const sidebarWalls = [];
    const arena = document.querySelector('[data-testid="player-arena"]');
    if (arena) {
      for (const el of arena.querySelectorAll('aside, section, div')) {
        if (el.matches('canvas, [data-testid="card-hand"], [role="dialog"], [data-testid="hades-dialogue-bust"], [data-testid="dialogue-slab"]')) continue;
        if (el.closest('[role="dialog"], [data-testid="card-hand"], [data-testid="tooltip-layer"]')) continue;
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) < 0.1) continue;
        const bg = cs.backgroundColor;
        const bgImg = cs.backgroundImage;
        const hasOpaqueColor = Boolean(
          bg &&
            bg !== 'rgba(0, 0, 0, 0)' &&
            bg !== 'transparent' &&
            !/^rgba\([^)]+,\s*0(\.0+)?\)$/.test(bg) &&
            !/^rgb\([^/]+\/\s*0(\.0+)?%?\)$/.test(bg)
        );
        const hasBgImage = Boolean(bgImg && bgImg !== 'none');
        if (!hasOpaqueColor && !hasBgImage) continue;
        const r = el.getBoundingClientRect();
        if (
          r.height >= 0.65 * innerH &&
          r.width >= 180 &&
          r.width <= 0.45 * innerW &&
          (r.left <= 4 || r.right >= innerW - 4)
        ) {
          sidebarWalls.push({
            tag: el.tagName,
            testId: el.getAttribute('data-testid'),
            rect: { left: r.left, right: r.right, width: r.width, height: r.height },
            bg,
            bgImg: hasBgImage ? bgImg.slice(0, 64) : 'none',
          });
        }
      }
    }

    return {
      innerW,
      innerH,
      matRect: { top: mr.top, bottom: mr.bottom, left: mr.left, right: mr.right, width: mr.width, height: mr.height },
      backing: { width: canvas.width, height: canvas.height },
      heroRect: hr ? { top: hr.top, bottom: hr.bottom, left: hr.left, right: hr.right, width: hr.width, height: hr.height } : null,
      enemies,
      sidebarWalls,
    };
  });

  const failures = [];
  if (data.matRect.width < 0.95 * data.innerW) {
    failures.push(`ArenaMat canvas width=${data.matRect.width.toFixed(1)} < 95% of viewport (${(0.95 * data.innerW).toFixed(1)})`);
  }
  if (data.matRect.height < 0.85 * data.innerH) {
    failures.push(`ArenaMat canvas height=${data.matRect.height.toFixed(1)} < 85% of viewport (${(0.85 * data.innerH).toFixed(1)})`);
  }
  if (data.innerW >= 1024 && (data.backing.width < 600 || data.backing.height < 400)) {
    failures.push(`ArenaMat canvas backing buffer too small: ${data.backing.width}x${data.backing.height} (< 600x400)`);
  }
  if (!data.heroRect) {
    failures.push('Missing Hero Standee [data-testid="hero-standee"] on stage');
  } else {
    if (data.innerW >= 1280 && data.heroRect.height < 160) {
      failures.push(`Hero Standee desktop height=${data.heroRect.height.toFixed(1)}px (< 160px)`);
    }
    if (
      data.heroRect.left < data.matRect.left - 8 ||
      data.heroRect.right > data.matRect.right + 8 ||
      data.heroRect.top < data.matRect.top - 8 ||
      data.heroRect.bottom > data.matRect.bottom + 8
    ) {
      failures.push(`Hero Standee lies outside ArenaMat bounds: ${JSON.stringify(data.heroRect)} vs ${JSON.stringify(data.matRect)}`);
    }
  }
  if (data.enemies.length < 1) {
    failures.push('Expected >= 1 visible Enemy Standee [data-standee-role="enemy"] ON stage');
  }
  for (const e of data.enemies) {
    if (
      e.rect.left < data.matRect.left - 8 ||
      e.rect.right > data.matRect.right + 8 ||
      e.rect.top < data.matRect.top - 8 ||
      e.rect.bottom > data.matRect.bottom + 8
    ) {
      failures.push(`Enemy Standee "${e.id}" lies outside ArenaMat bounds`);
    }
    if (data.heroRect && rectOverlapArea(data.heroRect, e.rect) > 0) {
      failures.push(`Hero Standee overlaps Enemy Standee "${e.id}"`);
    }
  }
  if (data.sidebarWalls.length > 0) {
    failures.push(`Detected 3-column boxed opaque dashboard sidebar wall(s): ${JSON.stringify(data.sidebarWalls)}`);
  }

  const metrics = {
    matCoverage: `${((data.matRect.width / data.innerW) * 100).toFixed(1)}%x${((data.matRect.height / data.innerH) * 100).toFixed(1)}%`,
    heroHeight: data.heroRect?.height,
    enemyCount: data.enemies.length,
    sidebarWalls: data.sidebarWalls.length,
  };
  if (failures.length > 0) failGate('Gate4:FullBleedLivingStage', failures, metrics);
  return { pass: true, gate: 4, metrics, failures: [] };
}

// ---------------------------------------------------------------------------
// Gate 5 — Zero Sliced Sidebars / Overflow Clipping & Typography Floor
// ---------------------------------------------------------------------------

export async function gate5ZeroOverflowClipping(page, opts = {}) {
  const { rootSelector = '[data-testid="player-arena"], [data-testid="dm-war-table"], [data-testid="character-studio"]' } = opts;
  const vp = page.viewportSize();
  const expectedViewportW = vp?.width ?? null;

  const audit = await page.evaluate(({ sel, expectedW }) => {
    const docEl = document.documentElement;
    const body = document.body;
    const innerW = window.innerWidth;
    const clientW = docEl.clientWidth;
    const scrollW = Math.max(docEl.scrollWidth, body ? body.scrollWidth : 0);
    const effectiveMaxW = expectedW !== null ? Math.min(expectedW, clientW || expectedW) : clientW;
    const roots = Array.from(document.querySelectorAll(sel));
    const scope = roots.length > 0 ? roots : [document.body];

    const clippedControls = [];
    const tinyTexts = [];

    const isVisible = (el) => {
      if (el.closest('[aria-hidden="true"]')) return false;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) < 0.05) return false;
      const r = el.getBoundingClientRect();
      return r.width >= 1 && r.height >= 1;
    };

    const getEffectiveScale = (el) => {
      let scale = 1;
      let cur = el;
      while (cur && cur !== document.documentElement) {
        const tf = getComputedStyle(cur).transform;
        if (tf && tf !== 'none') {
          try {
            const m = new DOMMatrixReadOnly(tf);
            const sx = Math.hypot(m.a, m.b);
            const sy = Math.hypot(m.c, m.d);
            scale *= Math.min(sx || 1, sy || 1);
          } catch {
            // ignore
          }
        }
        cur = cur.parentElement;
      }
      return scale;
    };

    for (const root of scope) {
      const containers = [root, ...root.querySelectorAll('*')].filter((el) => {
        if (!isVisible(el)) return false;
        const cs = getComputedStyle(el);
        return cs.overflowX === 'hidden' || cs.overflowX === 'clip' || cs.overflowY === 'hidden' || cs.overflowY === 'clip';
      });

      for (const container of containers) {
        const cr = container.getBoundingClientRect();
        const cs = getComputedStyle(container);
        const clipX = cs.overflowX === 'hidden' || cs.overflowX === 'clip';
        const clipY = cs.overflowY === 'hidden' || cs.overflowY === 'clip';
        const children = container.querySelectorAll(
          'button, a[href], input, [role="button"], [data-economy-token], [data-medallion-orb], [data-card], [data-standee-id]'
        );
        for (const ch of children) {
          if (!isVisible(ch)) continue;
          const r = ch.getBoundingClientRect();
          const outX = clipX && (r.left < cr.left - 1.5 || r.right > cr.right + 1.5);
          const outY = clipY && (r.top < cr.top - 1.5 || r.bottom > cr.bottom + 1.5);
          if (outX || outY) {
            clippedControls.push({
              container: container.getAttribute('data-testid') || container.tagName,
              child: ch.getAttribute('data-testid') || ch.getAttribute('data-card') || (ch.textContent || '').trim().slice(0, 24),
              outX,
              outY,
            });
            if (clippedControls.length >= 12) break;
          }
        }
      }

      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let node;
      while ((node = walker.nextNode())) {
        const txt = (node.nodeValue || '').trim();
        if (!txt) continue;
        const el = node.parentElement;
        if (!el || el.closest('svg, script, style, [aria-hidden="true"]')) continue;
        if (!isVisible(el)) continue;
        const fontPx = parseFloat(getComputedStyle(el).fontSize);
        const effPx = fontPx * getEffectiveScale(el);
        if (Number.isFinite(effPx) && effPx < 10.95) {
          tinyTexts.push({ text: txt.slice(0, 24), effPx: Number(effPx.toFixed(2)) });
          if (tinyTexts.length >= 10) break;
        }
      }
    }

    return { innerW, clientW, expectedW, effectiveMaxW, scrollW, clippedControls, tinyTexts };
  }, { sel: rootSelector, expectedW: expectedViewportW });

  const failures = [];
  if (audit.scrollW > audit.effectiveMaxW + 1) {
    failures.push(
      `Horizontal overflow detected: maxScrollWidth=${audit.scrollW} > allowedWidth=${audit.effectiveMaxW} (expectedViewportW=${audit.expectedW}, clientWidth=${audit.clientW}, innerWidth=${audit.innerW})`
    );
  }
  if (audit.expectedW !== null && audit.innerW > audit.expectedW + 1) {
    failures.push(
      `Layout viewport expanded past viewport width: window.innerWidth=${audit.innerW} > viewportWidth=${audit.expectedW}`
    );
  }
  if (audit.clippedControls.length > 0) {
    failures.push(`Interactive controls clipped by overflow:hidden/clip ancestor: ${JSON.stringify(audit.clippedControls)}`);
  }
  if (audit.tinyTexts.length > 0) {
    failures.push(`Visible text rendered below 10.95px minimum: ${JSON.stringify(audit.tinyTexts)}`);
  }

  const metrics = {
    scrollWidth: audit.scrollW,
    innerWidth: audit.innerW,
    clientWidth: audit.clientW,
    expectedViewportW: audit.expectedW,
    clippedControls: audit.clippedControls.length,
    tinyTexts: audit.tinyTexts.length,
  };
  if (failures.length > 0) failGate('Gate5:ZeroOverflowClipping', failures, metrics);
  return { pass: true, gate: 5, metrics, failures: [] };
}

// ---------------------------------------------------------------------------
// Gate 6 — Oversized Physical 3D Dice & Curved-Arc Modifiers
// ---------------------------------------------------------------------------

export async function pickAttackCard(page, opts = {}) {
  const { excludeIds = [] } = opts;
  const excludeClause = excludeIds
    .filter(Boolean)
    .map((id) => `:not([data-card="${id.replace(/"/g, '\\"')}"])`)
    .join('');

  const orderedSelectors = [
    `[data-testid="card-hand"] [data-card][data-territory="offence"]:not([data-card-spent="true"])${excludeClause}`,
    `[data-testid="card-hand"] [data-card][data-territory="arcane"]:not([data-card-spent="true"])${excludeClause}`,
    `[data-testid="card-hand"] [data-card]:not([data-card-spent="true"])${excludeClause}`,
    `[data-testid="card-hand"] [data-card][data-territory="offence"]:not([data-card-spent="true"])`,
    `[data-testid="card-hand"] [data-card]:not([data-card-spent="true"])`,
    `[data-testid="card-hand"] [data-card][data-territory="offence"]`,
    `[data-testid="card-hand"] [data-card]`,
  ];

  for (const sel of orderedSelectors) {
    const loc = page.locator(sel);
    const count = await loc.count();
    for (let i = 0; i < Math.min(count, 6); i++) {
      const card = loc.nth(i);
      if (await card.isVisible()) return card;
    }
  }
  return page.locator('[data-testid="card-hand"] [data-card]').first();
}

export async function gate6OversizedDiceAndModifiers(page, opts = {}) {
  const { expectFateTrigger = false, triggerClick = true } = opts;

  if (triggerClick) {
    const attackCard = await pickAttackCard(page);
    await assertVisible(attackCard, 'Gate6:trigger-card');
    await attackCard.click();
  }

  const dieLoc = page.locator('[data-testid="stage-die"][data-die-role="primary"], [data-testid="stage-die"]').first();
  await assertVisible(dieLoc, 'Gate6:stage-die', 10_000);

  const crestLoc = await resolveLocator(page, 'verdict-crest', { role: 'status' });
  await assertVisible(crestLoc, 'Gate6:verdict-crest', 10_000);

  const data = await page.evaluate(() => {
    const innerW = window.innerWidth;
    const die =
      document.querySelector('[data-testid="stage-die"][data-die-role="primary"]') ||
      document.querySelector('[data-testid="stage-die"]');
    const dr = die.getBoundingClientRect();
    const canvas = die.querySelector('canvas');

    let clippedByAncestor = false;
    let cur = die.parentElement;
    while (cur && cur !== document.documentElement) {
      const cs = getComputedStyle(cur);
      const clipsX = cs.overflow === 'hidden' || cs.overflow === 'clip' || cs.overflowX === 'hidden' || cs.overflowX === 'clip';
      const clipsY = cs.overflow === 'hidden' || cs.overflow === 'clip' || cs.overflowY === 'hidden' || cs.overflowY === 'clip';
      if (clipsX || clipsY) {
        const ar = cur.getBoundingClientRect();
        const outX = clipsX && (dr.left < ar.left - 1 || dr.right > ar.right + 1);
        const outY = clipsY && (dr.top < ar.top - 1 || dr.bottom > ar.bottom + 1);
        if (outX || outY) {
          clippedByAncestor = true;
          break;
        }
      }
      cur = cur.parentElement;
    }

    const crest = document.querySelector('[data-testid="verdict-crest"]');
    const cr = crest ? crest.getBoundingClientRect() : null;
    const crestText = crest ? (crest.textContent || '').trim() : '';
    let crestOccluded = false;
    if (crest && cr) {
      const hit = document.elementFromPoint(cr.left + cr.width / 2, cr.top + cr.height / 2);
      crestOccluded = !hit || (!crest.contains(hit) && hit !== crest);
    }

    const chips = Array.from(document.querySelectorAll('[data-testid="modifier-chip"]'))
      .filter((el) => getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().width > 0)
      .map((el) => (el.textContent || '').trim());

    const fates = Array.from(document.querySelectorAll('[data-testid="fate-trigger"]'))
      .filter((el) => getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().width > 0)
      .map((el) => el.getAttribute('data-fate-id'));

    return {
      innerW,
      dieRect: { width: dr.width, height: dr.height },
      gpu: die.getAttribute('data-gpu'),
      canvasBacking: canvas ? { width: canvas.width, height: canvas.height } : null,
      clippedByAncestor,
      crestRect: cr ? { width: cr.width, height: cr.height } : null,
      crestText,
      crestOccluded,
      chips,
      fates,
    };
  });

  const failures = [];
  if (data.innerW >= 1280 && (data.dieRect.width < 104 || data.dieRect.height < 104)) {
    failures.push(`Primary 3D die too small on desktop: ${data.dieRect.width.toFixed(1)}x${data.dieRect.height.toFixed(1)} (< 104x104)`);
  }
  if (data.clippedByAncestor) {
    failures.push('Primary 3D die is clipped by an overflow:hidden/clip ancestor');
  }
  if (data.gpu !== 'true') {
    failures.push(`Expected WebGL2 GPU 3D die (data-gpu="true"), got data-gpu="${data.gpu}"`);
  }
  if (!data.canvasBacking || data.canvasBacking.width < 160 || data.canvasBacking.height < 160) {
    failures.push(`3D die canvas backing resolution too small: ${JSON.stringify(data.canvasBacking)} (< 160x160)`);
  }
  if (!data.crestRect || data.crestRect.width < 64 || data.crestRect.height < 48) {
    failures.push(`Verdict Crest too small: ${JSON.stringify(data.crestRect)} (< 64x48)`);
  }
  if (!/\d+/.test(data.crestText)) {
    failures.push(`Verdict Crest missing numeric total: "${data.crestText}"`);
  }
  if (data.crestOccluded) {
    failures.push('Verdict Crest center is occluded by another element');
  }
  const signedChips = data.chips.filter((t) => /[+-]\d+/.test(t));
  if (signedChips.length < 1) {
    failures.push(`Expected >= 1 signed modifier-chip ([+-]\\d+), found: ${JSON.stringify(data.chips)}`);
  }
  if (expectFateTrigger && data.fates.length < 1) {
    failures.push('Expected >= 1 visible [data-testid="fate-trigger"] beside die before verdict lock');
  }

  const metrics = {
    dieSize: `${data.dieRect.width.toFixed(0)}x${data.dieRect.height.toFixed(0)}`,
    gpu: data.gpu,
    crestText: data.crestText,
    modifierChips: data.chips.length,
    fateTriggers: data.fates.length,
  };
  if (failures.length > 0) failGate('Gate6:OversizedDiceAndModifiers', failures, metrics);
  return { pass: true, gate: 6, metrics, failures: [] };
}

// ---------------------------------------------------------------------------
// Gate 7 — Standee-to-Standee VFX, Nat 1 Miss Safety, Hit-Stop & Damage Popups
// ---------------------------------------------------------------------------

export async function gate7StandeeVfxAndMissSafety(page, opts = {}) {
  const {
    checkCrit = false,
    checkMiss = false,
    missFirst = false,
    baselineSeq = null,
    triggerHitFn = null,
    triggerMissFn = null,
  } = opts;

  const fxCanvas = await resolveLocator(page, 'gpu-fx-canvas');
  await assertVisible(fxCanvas, 'Gate7:gpu-fx-canvas');

  const baseInfo = await page.evaluate(() => {
    const innerW = window.innerWidth;
    const innerH = window.innerHeight;
    const isVis = (el) => {
      if (!el) return false;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) < 0.05) return false;
      const r = el.getBoundingClientRect();
      return r.width >= 8 && r.height >= 8;
    };
    const box = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height };
    };
    const fx = document.querySelector('[data-testid="gpu-fx-canvas"]');
    const cs = getComputedStyle(fx);
    const mast = document.querySelector('[data-testid="command-mast"]');
    const hero = document.querySelector('[data-testid="hero-standee"], [data-standee-role="hero"]');
    const enemies = Array.from(document.querySelectorAll('[data-standee-role="enemy"]')).filter(isVis);
    const targetedEnemy = enemies.find((el) => el.getAttribute('data-targeted') === 'true') || enemies[0] || null;
    const hand = document.querySelector('[data-testid="card-hand"]');
    return {
      innerW,
      innerH,
      fxRect: box(fx),
      pointerEvents: cs.pointerEvents,
      seq: Number(fx.dataset.lastFxSeq ?? 0),
      mastRect: box(mast),
      heroRect: isVis(hero) ? box(hero) : null,
      enemyRect: targetedEnemy ? box(targetedEnemy) : null,
      enemyRects: enemies.map(box),
      handRect: isVis(hand) ? box(hand) : null,
    };
  });

  const failures = [];
  if (baseInfo.fxRect.width < 0.95 * baseInfo.innerW || baseInfo.fxRect.height < 0.95 * baseInfo.innerH) {
    failures.push(`gpu-fx-canvas does not cover full viewport: ${JSON.stringify(baseInfo.fxRect)}`);
  }
  if (baseInfo.pointerEvents !== 'none') {
    failures.push(`gpu-fx-canvas must have pointer-events:none, got "${baseInfo.pointerEvents}"`);
  }
  if (!baseInfo.enemyRect) {
    failures.push('Missing visible Enemy Standee [data-standee-role="enemy"] ON stage for Standee-to-Standee VFX verification');
  }

  const parsePoint = (str) => {
    if (!str || !str.includes(',')) return null;
    const [x, y] = str.split(',').map(Number);
    return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
  };
  const insidePad = (pt, rect, pad) =>
    Boolean(rect && pt.x >= rect.left - pad && pt.x <= rect.right + pad && pt.y >= rect.top - pad && pt.y <= rect.bottom + pad);

  const readHitState = async () =>
    page.evaluate(() => {
      const fx = document.querySelector('[data-testid="gpu-fx-canvas"]');
      const popups = Array.from(document.querySelectorAll('[data-testid="damage-popup"]'))
        .filter((el) => {
          const cs = getComputedStyle(el);
          const r = el.getBoundingClientRect();
          return cs.display !== 'none' && cs.visibility !== 'hidden' && parseFloat(cs.opacity) >= 0.05 && r.width > 0 && r.height > 0;
        })
        .map((el) => {
          const r = el.getBoundingClientRect();
          return {
            text: (el.textContent || '').trim(),
            rect: { top: r.top, bottom: r.bottom, left: r.left, right: r.right, cx: r.left + r.width / 2, cy: r.top + r.height / 2 },
          };
        });
      const critSplash = document.querySelector('[data-testid="crit-splash"]');
      const overrideBtn = document.querySelector('[data-testid="roll-damage-anyway-btn"]');
      const overrideVisible = Boolean(
        overrideBtn &&
          getComputedStyle(overrideBtn).display !== 'none' &&
          getComputedStyle(overrideBtn).visibility !== 'hidden' &&
          overrideBtn.getBoundingClientRect().width > 0
      );
      return {
        seq: Number(fx?.dataset.lastFxSeq ?? 0),
        kind: fx?.dataset.lastFxKind || '',
        from: fx?.dataset.lastFxFrom || '',
        to: fx?.dataset.lastFxTo || '',
        hitstopMs: Number(fx?.dataset.lastHitstopMs ?? 0),
        popups,
        overrideVisible,
        critSplashVisible: Boolean(
          critSplash &&
            getComputedStyle(critSplash).display !== 'none' &&
            getComputedStyle(critSplash).visibility !== 'hidden' &&
            critSplash.getBoundingClientRect().width > 0
        ),
      };
    });

  const waitForHitOutcome = async (prevSeq, maxWaitMs = 1500, stopOnOverride = false) => {
    const deadline = Date.now() + maxWaitMs;
    let st = await readHitState();
    while (Date.now() < deadline) {
      if (st.seq > prevSeq && st.popups.length > 0 && (!checkCrit || (st.hitstopMs >= 35 && st.critSplashVisible))) {
        return st;
      }
      if (stopOnOverride && st.overrideVisible) {
        return st;
      }
      await sleep(40);
      st = await readHitState();
    }
    return st;
  };

  const runMissPhase = async (beforeMissSeq) => {
    assert.ok(typeof triggerMissFn === 'function', 'Gate7 checkMiss requires triggerMissFn');
    // Tag currently visible pre-existing hit popups AND observe any NEW damage-popups spawned during Miss
    await page.evaluate(() => {
      const marker = '__e2ePreMissPopup';
      const counted = '__e2eCountedMissPopup';
      const isVis = (el) => {
        const cs = getComputedStyle(el);
        return cs.display !== 'none' && cs.visibility !== 'hidden' && parseFloat(cs.opacity) >= 0.05;
      };
      for (const el of document.querySelectorAll('[data-testid="damage-popup"]')) {
        if (isVis(el)) {
          el.dataset[marker] = '1';
        } else {
          delete el.dataset[marker];
        }
        delete el.dataset[counted];
      }
      window.__e2eMissNewPopups = 0;
      if (window.__e2eMissPopupObserver) {
        try {
          window.__e2eMissPopupObserver.disconnect();
        } catch {
          // ignore
        }
      }
      const checkNode = (node) => {
        if (!(node instanceof Element)) return;
        const targets = node.matches('[data-testid="damage-popup"]')
          ? [node, ...node.querySelectorAll('[data-testid="damage-popup"]')]
          : Array.from(node.querySelectorAll('[data-testid="damage-popup"]'));
        for (const el of targets) {
          if (!el.dataset[marker] && !el.dataset[counted] && isVis(el)) {
            el.dataset[counted] = '1';
            window.__e2eMissNewPopups += 1;
          }
        }
      };
      const obs = new MutationObserver((mutations) => {
        for (const m of mutations) {
          for (const n of m.addedNodes) checkNode(n);
          if (m.type === 'attributes' && m.target instanceof Element) checkNode(m.target);
        }
      });
      obs.observe(document.documentElement, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['data-testid', 'style', 'class', 'hidden'],
      });
      window.__e2eMissPopupObserver = obs;
    });

    let missState;
    try {
      await triggerMissFn();
      await sleep(400);
    } finally {
      missState = await page.evaluate(() => {
        const marker = '__e2ePreMissPopup';
        const counted = '__e2eCountedMissPopup';
        if (window.__e2eMissPopupObserver) {
          try {
            window.__e2eMissPopupObserver.disconnect();
          } catch {
            // ignore
          }
          delete window.__e2eMissPopupObserver;
        }
        const fx = document.querySelector('[data-testid="gpu-fx-canvas"]');
        const crest = document.querySelector('[data-testid="verdict-crest"]');
        const overrideBtn = document.querySelector('[data-testid="roll-damage-anyway-btn"]');
        const untaggedVisiblePopups = Array.from(document.querySelectorAll('[data-testid="damage-popup"]')).filter((el) => {
          const isPre = Boolean(el.dataset[marker]);
          delete el.dataset[marker];
          delete el.dataset[counted];
          if (isPre) return false;
          const cs = getComputedStyle(el);
          return cs.display !== 'none' && cs.visibility !== 'hidden' && parseFloat(cs.opacity) >= 0.05;
        }).length;
        const newPopups = Math.max(untaggedVisiblePopups, Number(window.__e2eMissNewPopups ?? 0));
        delete window.__e2eMissNewPopups;
        return {
          seq: Number(fx?.dataset.lastFxSeq ?? 0),
          kind: fx?.dataset.lastFxKind || '',
          verdict: crest?.getAttribute('data-verdict') || '',
          overrideVisible: Boolean(
            overrideBtn &&
              getComputedStyle(overrideBtn).display !== 'none' &&
              getComputedStyle(overrideBtn).visibility !== 'hidden' &&
              overrideBtn.getBoundingClientRect().width > 0
          ),
          newPopups,
        };
      });
    }

    const forbiddenMissFx = new Set(['thunder', 'fire', 'melee', 'psychic', 'arcane', 'crit']);
    if (missState.verdict !== 'nat1' && missState.verdict !== 'miss') {
      failures.push(`Expected miss/nat1 verdict-crest, got "${missState.verdict}"`);
    }
    if (missState.seq > beforeMissSeq && forbiddenMissFx.has(missState.kind)) {
      failures.push(`FORBIDDEN offensive VFX "${missState.kind}" fired on Nat 1 / Miss!`);
    }
    if (!missState.overrideVisible) {
      failures.push('Expected [data-testid="roll-damage-anyway-btn"] visible on Miss / Nat 1');
    }
    if (missState.newPopups > 0) {
      failures.push(`Expected 0 automatic damage-popups spawned on Miss / Nat 1, found ${missState.newPopups}`);
    }
    return missState;
  };

  let hitBaselineSeq = typeof baselineSeq === 'number' ? baselineSeq : baseInfo.seq;

  if (checkMiss && missFirst) {
    const missRes = await runMissPhase(baseInfo.seq);
    hitBaselineSeq = missRes.seq;
  }

  let hitState;
  if (triggerHitFn) {
    await triggerHitFn();
    hitState = await waitForHitOutcome(hitBaselineSeq, 1500, false);
  } else {
    const card = await pickAttackCard(page);
    await assertVisible(card, 'Gate7:attack-card');
    await card.click();
    hitState = await waitForHitOutcome(hitBaselineSeq, 1500, true);
    if (hitState.overrideVisible && hitState.popups.length === 0) {
      const preOverrideSeq = hitState.seq;
      await page.getByTestId('roll-damage-anyway-btn').first().click();
      hitState = await waitForHitOutcome(preOverrideSeq, 1500, false);
    }
  }

  if (hitState.seq <= hitBaselineSeq) {
    failures.push(`Expected gpu-fx-canvas data-last-fx-seq to increment (before=${hitBaselineSeq}, after=${hitState.seq})`);
  }
  const fromPt = parsePoint(hitState.from);
  const toPt = parsePoint(hitState.to);
  if (!fromPt || !toPt) {
    failures.push(`Missing/invalid VFX coordinates: from="${hitState.from}" to="${hitState.to}"`);
  } else {
    if (baseInfo.mastRect && (fromPt.y <= baseInfo.mastRect.bottom || toPt.y <= baseInfo.mastRect.bottom)) {
      failures.push(
        `VFX fired across top Command Mast! mastBottom=${baseInfo.mastRect.bottom}, from=${JSON.stringify(fromPt)}, to=${JSON.stringify(toPt)}`
      );
    }
    if (baseInfo.enemyRect) {
      const landedOnEnemy = baseInfo.enemyRects.some((er) => insidePad(toPt, er, 64));
      if (!landedOnEnemy) {
        failures.push(`VFX destination ${JSON.stringify(toPt)} did not land on any visible Enemy Standee ${JSON.stringify(baseInfo.enemyRects)}`);
      }
    }
    const fromOk = insidePad(fromPt, baseInfo.heroRect, 64) || insidePad(fromPt, baseInfo.handRect, 64);
    if (!fromOk) {
      failures.push(`VFX origin ${JSON.stringify(fromPt)} did not originate from Hero Standee or Card Hand`);
    }
  }

  if (hitState.popups.length === 0) {
    failures.push('Expected visible [data-testid="damage-popup"] on resolved hit');
  } else if (baseInfo.enemyRect) {
    const nearEnemy = hitState.popups.some(
      (p) => /\d+/.test(p.text) && baseInfo.enemyRects.some((er) => insidePad({ x: p.rect.cx, y: p.rect.cy }, er, 140))
    );
    if (!nearEnemy) {
      failures.push(`Damage popup(s) did not erupt near struck Enemy Standee: ${JSON.stringify(hitState.popups)}`);
    }
  }

  if (checkCrit) {
    if (hitState.hitstopMs < 35) {
      failures.push(`Expected Crit hitstop >= 35ms (nominal 45ms), got data-last-hitstop-ms=${hitState.hitstopMs}`);
    }
    if (!hitState.critSplashVisible) {
      failures.push('Expected visible [data-testid="crit-splash"] on Critical Hit');
    }
  }

  if (checkMiss && !missFirst) {
    await runMissPhase(hitState.seq);
  }

  const metrics = {
    lastFxSeq: hitState.seq,
    lastFxKind: hitState.kind,
    from: hitState.from,
    to: hitState.to,
    hitstopMs: hitState.hitstopMs,
  };
  if (failures.length > 0) failGate('Gate7:StandeeVfxAndMissSafety', failures, metrics);
  return { pass: true, gate: 7, metrics, failures: [] };
}

// ---------------------------------------------------------------------------
// Gate 8 — All 4 Mood Shifts, Single System Angle (-12deg) & Zero Flash Themes
// ---------------------------------------------------------------------------

export async function gate8MoodShiftsAngleAndThemes(page, opts = {}) {
  const { checkMoods = true, checkThemes = true } = opts;
  const failures = [];

  const angleInfo = await page.evaluate(() => {
    const cs = getComputedStyle(document.documentElement);
    return {
      sysAngle: cs.getPropertyValue('--sys-angle').trim(),
      sysAngleOrtho: cs.getPropertyValue('--sys-angle-ortho').trim(),
    };
  });

  if (angleInfo.sysAngle !== '-12deg') {
    failures.push(`Expected --sys-angle === "-12deg", got "${angleInfo.sysAngle}"`);
  }
  if (angleInfo.sysAngleOrtho !== '78deg') {
    failures.push(`Expected --sys-angle-ortho === "78deg", got "${angleInfo.sysAngleOrtho}"`);
  }

  if (checkMoods) {
    const arenaLoc = page.locator('[data-testid="player-arena"]').first();
    await assertVisible(arenaLoc, 'Gate8:player-arena');

    const baselineRect = await page.evaluate(() => {
      const m = document.querySelector('[data-testid="command-mast"]');
      return m ? m.getBoundingClientRect().toJSON() : null;
    });

    const toggleControlMood = async (ctrl, label, expectedAttr) => {
      const before = await arenaLoc.getAttribute(expectedAttr);
      await ctrl.click();
      await sleep(120);
      const after = await arenaLoc.getAttribute(expectedAttr);
      if (after === before) {
        failures.push(`Toggling "${label}" did not change player-arena[${expectedAttr}] (stayed "${after}")`);
      } else if (before !== 'true' && after !== 'true') {
        failures.push(`Toggling "${label}" did not activate player-arena[${expectedAttr}]="true" (got "${after}")`);
      }
      const mastNow = await page.evaluate(() => document.querySelector('[data-testid="command-mast"]')?.getBoundingClientRect().toJSON());
      if (baselineRect && mastNow && Math.abs(mastNow.height - baselineRect.height) > 2) {
        failures.push(`Mood shift "${expectedAttr}" caused CommandMast height drift: ${baselineRect.height} -> ${mastNow.height}`);
      }
      // Restore initial state
      await ctrl.click();
      await sleep(80);
    };

    const toggleFirstVisible = async (selectors, label, expectedAttr) => {
      for (const sel of selectors) {
        const loc = page.locator(sel).first();
        if ((await loc.count()) > 0 && (await loc.isVisible())) {
          await toggleControlMood(loc, label, expectedAttr);
          return true;
        }
      }
      failures.push(`Missing visible mood control (${label}) to toggle player-arena[${expectedAttr}]="true"`);
      return false;
    };

    await toggleFirstVisible(['[data-medallion-orb="hidden"]'], 'orb:hidden', 'data-unseen');
    await toggleFirstVisible(['[data-medallion-orb="displaced"]'], 'orb:displaced', 'data-cloak');
    await toggleFirstVisible(
      [
        '[data-medallion-orb="steady-aim"]',
        '[data-medallion-orb="advantage"]',
        '[data-medallion-orb="adv"]',
        '[data-testid="advantage-toggle"]',
        '[data-testid="adv-toggle"]',
        '[data-testid="player-arena"] [role="button"][aria-label*="steady aim" i]',
        '[data-testid="player-arena"] button[aria-label*="steady aim" i]',
        '[data-testid="player-arena"] [role="button"][aria-label*="advantage" i]',
        '[data-testid="player-arena"] button[aria-label*="advantage" i]',
      ],
      'orb:steady-aim/advantage',
      'data-adv'
    );

    // Verify all 4 mood attributes exist on player-arena
    const moodAttrs = await page.evaluate(() => {
      const arena = document.querySelector('[data-testid="player-arena"]');
      return {
        hasUnseen: arena?.hasAttribute('data-unseen') ?? false,
        hasLow: arena?.hasAttribute('data-low') ?? false,
        hasAdv: arena?.hasAttribute('data-adv') ?? false,
        hasCloak: arena?.hasAttribute('data-cloak') ?? false,
      };
    });
    for (const [k, v] of Object.entries(moodAttrs)) {
      if (!v) failures.push(`player-arena missing mood attribute (${k}=false)`);
    }
  }

  let transitionViolations = [];
  if (checkThemes) {
    const themeCycle = ['dark', 'paper', 'grimoire', 'vellum', 'dark'];
    for (const theme of themeCycle) {
      const option = page.getByTestId(`theme-option-${theme}`);
      if ((await option.count()) === 0 || !(await option.first().isVisible())) {
        // Open switcher popover if theme options are unmounted or mounted-hidden (display:none)
        const switcher = await resolveLocator(page, 'theme-switcher', { role: 'button', name: /theme/i });
        if ((await switcher.count()) > 0 && (await switcher.first().isVisible())) {
          await switcher.first().click().catch(() => {});
          await sleep(100);
        }
      }
      await assertVisible(option, `Gate8:theme-option-${theme}`);
      await option.first().click();
      await sleep(80);
      const activeTheme = await page.evaluate(() => document.documentElement.dataset.theme);
      if (activeTheme !== theme) {
        failures.push(`Expected html[data-theme="${theme}"], got "${activeTheme}"`);
      }
      const found = await page.evaluate(() => {
        const bad = [];
        const nodes = document.querySelectorAll(
          'button, [data-card], [data-economy-token], [data-medallion-orb], [data-testid="command-mast"], [data-standee-id]'
        );
        for (const el of nodes) {
          const cs = getComputedStyle(el);
          if (cs.display === 'none' || cs.visibility === 'hidden') continue;
          const dur = cs.transitionDuration
            .split(',')
            .map((s) => parseFloat(s))
            .some((n) => n > 0);
          if (!dur) continue;
          if (/\b(all|background|background-color)\b/i.test(cs.transitionProperty)) {
            bad.push({
              tag: el.tagName,
              testId: el.getAttribute('data-testid') || el.getAttribute('data-card'),
              prop: cs.transitionProperty,
              dur: cs.transitionDuration,
            });
            if (bad.length >= 8) break;
          }
        }
        return bad;
      });
      if (found.length > 0) {
        transitionViolations.push({ theme, bad: found });
      }
    }
  }

  if (transitionViolations.length > 0) {
    failures.push(`Detected forbidden transition:background/all during theme switch: ${JSON.stringify(transitionViolations)}`);
  }

  const metrics = {
    sysAngle: angleInfo.sysAngle,
    sysAngleOrtho: angleInfo.sysAngleOrtho,
    transitionViolations: transitionViolations.length,
  };
  if (failures.length > 0) failGate('Gate8:MoodShiftsAngleAndThemes', failures, metrics);
  return { pass: true, gate: 8, metrics, failures: [] };
}

// ---------------------------------------------------------------------------
// Gate 9 — True 280ms 4-Deep Lockable CK3 Nested Tooltips (Arena & DM)
// ---------------------------------------------------------------------------

export async function gate9Ck3NestedTooltips(page, opts = {}) {
  const {
    surface = 'arena',
    runRestingGuard = true,
    runPressGuard = true,
    run24StepApproach = true,
    screenshotSubDir = null,
    screenshotName = null,
    onDepth4Open = null,
  } = opts;
  const failures = [];
  const vp = page.viewportSize() || (await page.evaluate(() => ({ width: window.innerWidth, height: window.innerHeight })));
  const maxX = Math.max(8, vp.width - 10);
  const maxY = Math.max(8, vp.height - 10);
  const neutral = { x: 12, y: 12 };

  const pointOutside = (box) => {
    if (!box) return neutral;
    const x = box.x > 40 ? 12 : Math.min(maxX, box.x + box.width + 32);
    const y = box.y > 40 ? 12 : Math.min(maxY, box.y + box.height + 32);
    return { x, y };
  };

  const clearTooltips = async (avoidBox = null) => {
    const pt = pointOutside(avoidBox);
    await page.mouse.move(pt.x, pt.y);
    for (let i = 0; i < 5; i++) {
      await page.keyboard.press('Escape');
      await sleep(30);
    }
    await sleep(320);
  };

  const findSlowControlTrigger = async () => {
    const orderedSelectors =
      surface === 'dm'
        ? [
            '[data-testid="dm-cr-bar"][data-slow="true"]',
            '[data-tooltip-trigger][data-slow="true"]:not([data-card])',
            '[data-testid="dm-cr-bar"]',
            '[data-testid="dm-initiative-track"] [data-tooltip-trigger]',
          ]
        : [
            '[data-testid="mast-ac-shield"][data-slow="true"]',
            '[data-testid="mast-hp-bar"][data-slow="true"]',
            '[data-tooltip-trigger][data-slow="true"]:not([data-card])',
            '[data-testid="mast-ac-shield"]',
            '[data-testid="mast-hp-bar"]',
            '[data-testid="dm-cr-bar"]',
            '[data-tooltip-trigger][data-slow="true"]',
            '[data-testid="card-hand"] [data-card]',
          ];

    for (const sel of orderedSelectors) {
      const loc = page.locator(sel);
      const count = await loc.count();
      for (let i = 0; i < Math.min(count, 4); i++) {
        const candidate = loc.nth(i);
        if (await candidate.isVisible()) {
          const box = await candidate.boundingBox();
          if (box && box.width >= 8 && box.height >= 8) {
            return { locator: candidate, box, selector: sel };
          }
        }
      }
    }
    return null;
  };

  await clearTooltips();

  // 9.1 Slow active control (~280ms open delay) + press-guard + card-hover pin
  const slowFound = await findSlowControlTrigger();
  if (slowFound) {
    const sb = slowFound.box;
    const outPt = pointOutside(sb);
    await page.mouse.move(outPt.x, outPt.y);
    await sleep(60);
    await page.mouse.move(sb.x + sb.width / 2, sb.y + sb.height / 2);
    await sleep(80);
    const earlyCount = await page.getByTestId('tooltip-card').count();
    if (earlyCount > 0) {
      failures.push(`[${surface}] Active control tooltip opened too early at +80ms (expected ~280ms slow delay)`);
    }
    await sleep(300);
    const openCount = await page.getByTestId('tooltip-card').count();
    if (openCount < 1) {
      failures.push(`[${surface}] Active control tooltip failed to open by +380ms (selector=${slowFound.selector})`);
    } else {
      const card = page.getByTestId('tooltip-card').first();
      const lockedBefore = await card.getAttribute('data-locked');
      if (lockedBefore === 'true') {
        failures.push(`[${surface}] Slow control tooltip should start unlocked (data-locked="false")`);
      }
      // 9.7 Press-cancels-card guard (safe on non-destructive slow control)
      if (runPressGuard) {
        await page.mouse.click(sb.x + sb.width / 2, sb.y + sb.height / 2);
        await sleep(100);
        const afterClick = await page.getByTestId('tooltip-card').count();
        await sleep(550);
        const afterRest = await page.getByTestId('tooltip-card').count();
        if (afterClick !== 0 || afterRest !== 0) {
          failures.push(`[${surface}] Press-cancels-card guard failed: afterClick=${afterClick}, afterRest=${afterRest}`);
        }
      }
      // Re-open & verify moving pointer onto slow tooltip card pins it (OPEN_SLOW_MS 280ms + LOCK_MS 480ms = 760ms)
      await clearTooltips(sb);
      await page.mouse.move(sb.x + sb.width / 2, sb.y + sb.height / 2);
      await sleep(360);
      if ((await page.getByTestId('tooltip-card').count()) < 1) {
        failures.push(`[${surface}] Slow control tooltip failed to reopen after clearTooltips for card-hover pin check`);
      } else {
        const cb = await page.getByTestId('tooltip-card').first().boundingBox();
        if (!cb) {
          failures.push(`[${surface}] Slow control tooltip card had null boundingBox during card-hover pin check`);
        } else {
          await page.mouse.move(cb.x + cb.width / 2, cb.y + cb.height / 2, { steps: 6 });
          await sleep(540); // >= 900ms total (> 280ms OPEN_SLOW_MS + 480ms LOCK_MS = 760ms)
          const tipAfterHover = page.getByTestId('tooltip-card').first();
          const lockedNow = (await tipAfterHover.count()) > 0 ? await tipAfterHover.getAttribute('data-locked') : null;
          if (lockedNow !== 'true') {
            failures.push(`[${surface}] Moving pointer onto slow tooltip card did not pin it (data-locked="${lockedNow}")`);
          }
        }
      }
    }
  } else {
    failures.push(`[${surface}] Could not locate active control tooltip trigger`);
  }

  await clearTooltips();

  // 9.2 Inline <Term> / [?] hold-to-pin (OPEN_MS 140ms + LOCK_MS 480ms = 620ms) + 9.3 4-deep nesting + 9.4 Escape
  const inlineTrigger = page.locator('[data-testid="footnote-trigger"]:visible, [data-tooltip-trigger]:not([data-slow="true"]):visible').first();
  await assertVisible(inlineTrigger, `Gate9(${surface}):inline-trigger`);
  const ib = await inlineTrigger.boundingBox();
  await page.mouse.move(ib.x + ib.width / 2, ib.y + ib.height / 2, { steps: 8 });
  await sleep(240); // > 140ms OPEN_MS
  if ((await page.getByTestId('tooltip-card').count()) < 1) {
    failures.push(`[${surface}] Inline tooltip trigger failed to open within 240ms`);
  }
  await sleep(520); // Total 760ms > 620ms (OPEN_MS 140ms + LOCK_MS 480ms)
  const depth1Card = page.locator('[data-testid="tooltip-card"][data-tooltip-depth="1"]').first();
  const depth1Locked = (await depth1Card.count()) > 0 ? await depth1Card.getAttribute('data-locked') : null;
  if (depth1Locked !== 'true') {
    failures.push(`[${surface}] Inline tooltip failed 480ms hold-to-pin (data-locked="${depth1Locked}")`);
  }
  const outInline = pointOutside(ib);
  await page.mouse.move(outInline.x, outInline.y);
  await sleep(350); // > 280ms CLOSE_MS
  if ((await page.locator('[data-testid="tooltip-card"][data-tooltip-depth="1"]').count()) !== 1) {
    failures.push(`[${surface}] Pinned depth-1 tooltip closed after pointer left`);
  }

  // Climb depths 2 -> 3 -> 4 via nested [data-tooltip-trigger]
  for (let targetDepth = 2; targetDepth <= 4; targetDepth++) {
    const parentCard = page.locator(`[data-testid="tooltip-card"][data-tooltip-depth="${targetDepth - 1}"]`).first();
    if ((await parentCard.count()) === 0) {
      failures.push(`[${surface}] Missing parent depth ${targetDepth - 1} tooltip card`);
      break;
    }
    const nested = parentCard.locator('[data-tooltip-trigger]:visible').first();
    if ((await nested.count()) === 0) {
      failures.push(`[${surface}] Depth ${targetDepth - 1} tooltip card has no visible nested [data-tooltip-trigger] to reach depth ${targetDepth}`);
      break;
    }
    const nb = await nested.boundingBox();
    assert.ok(nb, `Gate9(${surface}): depth ${targetDepth} nested trigger box missing`);
    await page.mouse.move(nb.x + nb.width / 2, nb.y + nb.height / 2, { steps: 6 });
    await sleep(240);
    await nested.click(); // Pin immediately for reliable deep climb
    await sleep(120);
    const opened = await page.locator(`[data-testid="tooltip-card"][data-tooltip-depth="${targetDepth}"]`).count();
    if (opened !== 1) {
      failures.push(`[${surface}] Failed to open tooltip at depth ${targetDepth}`);
      break;
    }
  }

  const stackAudit = await page.evaluate(() => {
    const innerW = window.innerWidth;
    const innerH = window.innerHeight;
    const cards = Array.from(document.querySelectorAll('[data-testid="tooltip-card"]')).map((el) => {
      const r = el.getBoundingClientRect();
      return {
        depth: Number(el.getAttribute('data-tooltip-depth')),
        locked: el.getAttribute('data-locked'),
        rect: { top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height },
      };
    });
    return { innerW, innerH, cards };
  });

  let savedScreenshot = null;
  if (stackAudit.cards.length !== 4) {
    failures.push(`[${surface}] Expected 4 stacked tooltip cards at depth 1..4, found ${stackAudit.cards.length}`);
  } else {
    for (const c of stackAudit.cards) {
      if (c.rect.left < 0 || c.rect.top < 0 || c.rect.right > stackAudit.innerW + 1 || c.rect.bottom > stackAudit.innerH + 1) {
        failures.push(`[${surface}] Tooltip depth ${c.depth} overflows viewport: ${JSON.stringify(c.rect)}`);
      }
    }
    if (stackAudit.innerW >= 1400) {
      for (let i = 0; i < stackAudit.cards.length; i++) {
        for (let j = i + 1; j < stackAudit.cards.length; j++) {
          const area = rectOverlapArea(stackAudit.cards[i].rect, stackAudit.cards[j].rect);
          if (area > 0) {
            failures.push(
              `[${surface}] Tooltip depth ${stackAudit.cards[i].depth} and ${stackAudit.cards[j].depth} overlap by ${area.toFixed(1)}px²`
            );
          }
        }
      }
    }

    // Capture 4-deep tooltip evidence WHILE all 4 verified tooltip cards are open (BEFORE Escape unwind!)
    if (screenshotSubDir && screenshotName) {
      savedScreenshot = await captureScreenshot(page, screenshotSubDir, screenshotName);
    }
    if (typeof onDepth4Open === 'function') {
      await onDepth4Open(stackAudit);
    }

    // 9.4 Escape pops deepest-first (4 -> 3 -> 2 -> 1 -> 0)
    for (let expectedLen = 3; expectedLen >= 0; expectedLen--) {
      await page.keyboard.press('Escape');
      await sleep(80);
      const depths = await page.evaluate(() =>
        Array.from(document.querySelectorAll('[data-testid="tooltip-card"]'))
          .map((el) => Number(el.getAttribute('data-tooltip-depth')))
          .sort((a, b) => a - b)
      );
      const expected = Array.from({ length: expectedLen }, (_, i) => i + 1);
      if (JSON.stringify(depths) !== JSON.stringify(expected)) {
        failures.push(`[${surface}] Escape unwind mismatch: expected depths ${JSON.stringify(expected)}, got ${JSON.stringify(depths)}`);
      }
    }
  }

  // 9.5 24-Step Cold-Pointer Cardinal Approach onto [?] Footnote Triggers (dynamic viewport bounds, zero silent skips)
  if (run24StepApproach) {
    const fnTriggers = page.locator('[data-testid="footnote-trigger"]:visible');
    const fnTotal = await fnTriggers.count();
    if (fnTotal < 1) {
      failures.push(`[${surface}] Missing visible [data-testid="footnote-trigger"] [?] marks for 24-step approach check`);
    } else {
      const cardinals = [
        [-48, 0],
        [48, 0],
        [0, -48],
        [0, 48],
      ];
      let testedCount = 0;
      for (let idx = 0; idx < fnTotal && testedCount < 4; idx++) {
        const trig = fnTriggers.nth(idx);
        if (!(await trig.isVisible())) continue;
        const tb = await trig.boundingBox();
        if (!tb || tb.width < 4 || tb.height < 4) continue;
        testedCount++;
        const cx = tb.x + tb.width / 2;
        const cy = tb.y + tb.height / 2;
        for (const [dx, dy] of cardinals) {
          await clearTooltips(tb);
          const sx = Math.max(4, Math.min(maxX, cx + dx));
          const sy = Math.max(4, Math.min(maxY, cy + dy));
          await page.mouse.move(sx, sy);
          await sleep(40);
          await page.mouse.move(cx, cy, { steps: 24 });
          await sleep(240);
          const hitOk = await page.evaluate(({ x, y }) => {
            const topEl = document.elementsFromPoint(x, y)[0];
            return Boolean(topEl && topEl.closest('[data-testid="footnote-trigger"]'));
          }, { x: cx, y: cy });
          const opened = (await page.getByTestId('tooltip-card').count()) >= 1;
          if (!hitOk || !opened) {
            failures.push(
              `[${surface}] 24-step approach (${dx},${dy}) to footnote-trigger #${idx} failed (hitOk=${hitOk}, opened=${opened})`
            );
            break;
          }
        }
      }
      if (testedCount < 1) {
        failures.push(`[${surface}] 24-step approach tested 0 visible [data-testid="footnote-trigger"] elements`);
      }
    }
  }

  // 9.6 Resting-pointer guard (matches Tooltip.tsx real contract, zero silent skips)
  if (runRestingGuard) {
    await clearTooltips();
    const firstTrig = page.locator('[data-tooltip-trigger]:visible').first();
    if ((await firstTrig.count()) === 0) {
      failures.push(`[${surface}] No visible [data-tooltip-trigger] present for resting-pointer guard`);
    } else {
      const fb = await firstTrig.boundingBox();
      if (!fb || fb.width < 2 || fb.height < 2) {
        failures.push(`[${surface}] Visible [data-tooltip-trigger] had null/zero bounding box for resting-pointer guard`);
      } else {
        const cx = fb.x + fb.width / 2;
        const cy = fb.y + fb.height / 2;
        const outPt = pointOutside(fb);
        await page.mouse.move(outPt.x, outPt.y);
        await sleep(50);
        await page.mouse.move(cx, cy);
        await sleep(360);
        const openedBeforeEsc = await page.getByTestId('tooltip-card').count();
        if (openedBeforeEsc < 1) {
          failures.push(`[${surface}] Resting-pointer guard trigger failed to open on initial hover`);
        } else {
          // Dismiss with Escape while cursor stays stationary on trigger -> MUST stay closed while resting
          await page.keyboard.press('Escape');
          await sleep(600);
          const reopenedWhileResting = await page.getByTestId('tooltip-card').count();
          if (reopenedWhileResting > 0) {
            failures.push(`[${surface}] Resting-pointer guard violated: tooltip spontaneously reopened while mouse stayed stationary`);
          }
          // Leave trigger completely and deliberately re-enter -> MUST cleanly reopen (matches Tooltip.tsx pointerenter contract)
          await page.mouse.move(outPt.x, outPt.y);
          await sleep(80);
          await page.mouse.move(cx, cy);
          await sleep(360);
          const reopenedAfterReenter = await page.getByTestId('tooltip-card').count();
          if (reopenedAfterReenter < 1) {
            failures.push(`[${surface}] Tooltip failed to reopen after leaving trigger and deliberately re-entering`);
          }
        }
      }
    }
  }

  await clearTooltips();

  const metrics = {
    surface,
    maxDepthReached: stackAudit.cards.length,
    savedScreenshot,
  };
  if (failures.length > 0) failGate(`Gate9:Ck3NestedTooltips(${surface})`, failures, metrics);
  return { pass: true, gate: 9, metrics, failures: [] };
}

// ---------------------------------------------------------------------------
// Gate 10 — Hades Breaking-the-Frame Dialogue Busts, Scene Banners & Reaction Surge
// ---------------------------------------------------------------------------

export async function gate10HadesCinemaAndReactionSurge(page, opts = {}) {
  const { checkDialogue = true, checkSceneBanner = false, checkReactionSurge = true } = opts;
  const failures = [];
  const metrics = {};

  if (checkDialogue) {
    const bust = await resolveLocator(page, 'hades-dialogue-bust', { role: 'img' });
    const slab = await resolveLocator(page, 'dialogue-slab', { role: 'region', name: /dialogue|narration/i });
    await assertVisible(bust, 'Gate10:hades-dialogue-bust');
    await assertVisible(slab, 'Gate10:dialogue-slab');

    const dlg = await page.evaluate(() => {
      const innerW = window.innerWidth;
      const b = document.querySelector('[data-testid="hades-dialogue-bust"]');
      const s = document.querySelector('[data-testid="dialogue-slab"]');
      const br = b.getBoundingClientRect();
      const sr = s.getBoundingClientRect();
      const svg = b.tagName.toLowerCase() === 'svg' ? b : b.querySelector('svg');
      const img = b.tagName.toLowerCase() === 'img' ? b : b.querySelector('img');
      const canvas = b.tagName.toLowerCase() === 'canvas' ? b : b.querySelector('canvas');
      let primitives = 0;
      let fills = 0;
      if (svg) {
        const prims = svg.querySelectorAll('path, circle, ellipse, rect, polygon, polyline');
        primitives = prims.length;
        const set = new Set();
        for (const p of prims) {
          const f = p.getAttribute('fill') || getComputedStyle(p).fill;
          if (f && f !== 'none' && f !== 'transparent') set.add(f);
        }
        fills = set.size;
      } else if (img && img.complete && img.naturalHeight >= 180) {
        primitives = 16;
        fills = 6;
      } else if (canvas && canvas.height >= 180) {
        primitives = 16;
        fills = 6;
      }
      const hand = document.querySelector('[data-testid="card-hand"]');
      const chronicle = document.querySelector('[data-testid="comic-chronicle"]');
      return {
        innerW,
        bustRect: { top: br.top, bottom: br.bottom, height: br.height, width: br.width },
        slabRect: { top: sr.top, bottom: sr.bottom, height: sr.height, width: sr.width },
        primitives,
        fills,
        handMounted: Boolean(hand),
        chronicleText: chronicle ? (chronicle.textContent || '').trim() : '',
      };
    });

    if (dlg.innerW >= 1280 && dlg.bustRect.height < 180) {
      failures.push(`Hades Dialogue Bust height=${dlg.bustRect.height.toFixed(1)}px (< 180px desktop floor)`);
    }
    if (dlg.bustRect.top >= dlg.slabRect.top - 12) {
      failures.push(`Hades Dialogue Bust does not break top edge of dialogue-slab (bust.top=${dlg.bustRect.top.toFixed(1)}, slab.top=${dlg.slabRect.top.toFixed(1)})`);
    }
    if (dlg.primitives < 8 || dlg.fills < 3) {
      failures.push(`Hades Dialogue Bust lacks rich multi-layer illustration (primitives=${dlg.primitives}, fills=${dlg.fills})`);
    }
    if (!dlg.handMounted) {
      failures.push('card-hand unmounted while Hades dialogue active');
    }
    metrics.bustHeight = dlg.bustRect.height;
    metrics.breakDeltaPx = Number((dlg.slabRect.top - dlg.bustRect.top).toFixed(1));
  }

  if (checkSceneBanner) {
    const banner = await resolveLocator(page, 'scene-chapter-banner', { role: 'status' });
    await assertVisible(banner, 'Gate10:scene-chapter-banner');
    const nonBlocking = await page.evaluate(() => {
      const b = document.querySelector('[data-testid="scene-chapter-banner"]');
      return {
        text: (b?.textContent || '').trim(),
        pointerEvents: b ? getComputedStyle(b).pointerEvents : '',
      };
    });
    if (!nonBlocking.text) failures.push('scene-chapter-banner has empty title');
    if (nonBlocking.pointerEvents !== 'none') {
      failures.push(`scene-chapter-banner should be non-blocking (pointer-events:none), got "${nonBlocking.pointerEvents}"`);
    }
  }

  if (checkReactionSurge) {
    const banner = await resolveLocator(page, 'reaction-surge-banner', { role: 'alert' });
    await assertVisible(banner, 'Gate10:reaction-surge-banner');
    const card = page.getByTestId('reaction-surge-card').first();
    await assertVisible(card, 'Gate10:reaction-surge-card');

    const surge = await page.evaluate(() => {
      const innerH = window.innerHeight;
      const cards = Array.from(document.querySelectorAll('[data-testid="reaction-surge-card"]')).map((el) => {
        const r = el.getBoundingClientRect();
        return { bottom: r.bottom, text: (el.textContent || '').trim() };
      });
      return { innerH, cards };
    });

    if (surge.cards.length < 1) {
      failures.push('Expected >= 1 visible reaction-surge-card');
    } else {
      for (const sc of surge.cards) {
        if (sc.bottom > surge.innerH - 4) {
          failures.push(`reaction-surge-card clipped at bottom: ${sc.bottom.toFixed(1)} > ${surge.innerH - 4}`);
        }
        if (!/BLOCKS|HALVES|REDUCES|COUNTER|REROLL|AC \d+|TAKE \d+/i.test(sc.text)) {
          failures.push(`reaction-surge-card missing live outcome verdict string: "${sc.text}"`);
        }
      }
    }
    metrics.reactionCards = surge.cards.length;
  }

  if (failures.length > 0) failGate('Gate10:HadesCinemaAndReactionSurge', failures, metrics);
  return { pass: true, gate: 10, metrics, failures: [] };
}

// ---------------------------------------------------------------------------
// Gate 11 — BG3-Tier Dossiers & DM Commander's War Table Parity
// ---------------------------------------------------------------------------

export async function gate11DossiersAndDmParity(page, opts = {}) {
  const { mode = 'all' } = opts; // 'paper-doll' | 'spellbook' | 'dm-war-table' | 'all'
  const failures = [];
  const metrics = { mode };

  if (mode === 'paper-doll' || mode === 'all') {
    await assertVisible(await resolveLocator(page, 'inventory-paper-doll'), 'Gate11A:inventory-paper-doll');
    await assertVisible(await resolveLocator(page, 'paper-doll-portrait'), 'Gate11A:paper-doll-portrait');
    await assertVisible(await resolveLocator(page, 'inventory-satchel-grid'), 'Gate11A:inventory-satchel-grid');
    await assertVisible(await resolveLocator(page, 'attunement-gems'), 'Gate11A:attunement-gems');

    const pd = await page.evaluate(() => {
      const portrait = document.querySelector('[data-testid="paper-doll-portrait"]').getBoundingClientRect();
      const requiredSlots = ['main-hand', 'off-hand', 'armor', 'cloak', 'neck', 'ring-1', 'feet', 'belt'];
      const missing = [];
      let leftCount = 0;
      let rightCount = 0;
      for (const s of requiredSlots) {
        const el =
          document.querySelector(`[data-testid="paper-doll-slot-${s}"]`) ||
          document.querySelector(`[data-paper-doll-slot="${s}"]`);
        if (!el || getComputedStyle(el).display === 'none') {
          missing.push(s);
          continue;
        }
        const r = el.getBoundingClientRect();
        if (r.right <= portrait.left + 16) leftCount++;
        if (r.left >= portrait.right - 16) rightCount++;
      }
      return { missing, leftCount, rightCount };
    });

    if (pd.missing.length > 0) {
      failures.push(`Paper-Doll missing required equipment slots: ${pd.missing.join(', ')}`);
    }
    if (pd.leftCount < 2 || pd.rightCount < 2) {
      failures.push(`Paper-Doll slots do not surround portrait (left=${pd.leftCount}, right=${pd.rightCount}; need >= 2 each)`);
    }
    metrics.paperDoll = pd;
  }

  if (mode === 'spellbook' || mode === 'all') {
    await assertVisible(await resolveLocator(page, 'spellbook-folio'), 'Gate11B:spellbook-folio');
    await assertVisible(await resolveLocator(page, 'spellbook-crystal-rack'), 'Gate11B:spellbook-crystal-rack');
    await assertVisible(await resolveLocator(page, 'spellbook-cast-seal'), 'Gate11B:spellbook-cast-seal');
    await assertVisible(await resolveLocator(page, 'spellbook-source-select'), 'Gate11B:spellbook-source-select');

    const sb = await page.evaluate(() => {
      const innerW = window.innerWidth;
      const left = document.querySelector('[data-testid="spellbook-folio-left"]')?.getBoundingClientRect();
      const right = document.querySelector('[data-testid="spellbook-folio-right"]')?.getBoundingClientRect();
      const rack = document.querySelector('[data-testid="spellbook-crystal-rack"]')?.getBoundingClientRect();
      return {
        innerW,
        left: left ? { top: left.top, right: left.right, width: left.width } : null,
        right: right ? { top: right.top, left: right.left, width: right.width } : null,
        rack: rack ? { bottom: rack.bottom } : null,
      };
    });

    if (!sb.left || !sb.right) {
      failures.push('Spellbook Open Folio missing spellbook-folio-left or spellbook-folio-right page');
    } else if (sb.innerW >= 1280) {
      if (sb.left.right > sb.right.left + 32 || Math.abs(sb.left.top - sb.right.top) > 40) {
        failures.push(`Spellbook pages are not side-by-side spread: left=${JSON.stringify(sb.left)}, right=${JSON.stringify(sb.right)}`);
      }
      if (sb.rack && sb.rack.bottom > sb.left.top + 32) {
        failures.push(`Spellbook crystal rack not positioned above spread (rack.bottom=${sb.rack.bottom}, left.top=${sb.left.top})`);
      }
    }
    metrics.spellbook = sb;
  }

  if (mode === 'dm-war-table' || mode === 'all') {
    await assertVisible(await resolveLocator(page, 'dm-war-table', { role: 'main' }), 'Gate11C:dm-war-table');
    await assertVisible(await resolveLocator(page, 'dm-director-mast', { role: 'banner' }), 'Gate11C:dm-director-mast');
    await assertVisible(await resolveLocator(page, 'dm-tactical-stage'), 'Gate11C:dm-tactical-stage');
    await assertVisible(await resolveLocator(page, 'dm-initiative-track'), 'Gate11C:dm-initiative-track');
    await assertVisible(await resolveLocator(page, 'dm-cr-bar'), 'Gate11C:dm-cr-bar');
    await assertVisible(await resolveLocator(page, 'dm-next-turn-btn'), 'Gate11C:dm-next-turn-btn');
    await assertVisible(await resolveLocator(page, 'dm-undo-btn'), 'Gate11C:dm-undo-btn');
    await assertVisible(await resolveLocator(page, 'dm-codm-dock'), 'Gate11C:dm-codm-dock');

    const dm = await page.evaluate(() => {
      const innerW = window.innerWidth;
      const innerH = window.innerHeight;
      const mast = document.querySelector('[data-testid="dm-director-mast"]').getBoundingClientRect();
      const stage = document.querySelector('[data-testid="dm-tactical-stage"]').getBoundingClientRect();
      const heroes = document.querySelectorAll('[data-testid="dm-tactical-stage"] [data-standee-role="hero"]').length;
      const enemies = document.querySelectorAll('[data-testid="dm-tactical-stage"] [data-standee-role="enemy"]').length;
      const tables = Array.from(document.querySelectorAll('[data-testid="dm-war-table"] table')).filter((t) => {
        const cs = getComputedStyle(t);
        const r = t.getBoundingClientRect();
        return cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 10 && r.height > 10;
      }).length;
      return {
        innerW,
        innerH,
        mastHeight: mast.height,
        stageWidth: stage.width,
        stageHeight: stage.height,
        heroes,
        enemies,
        tables,
      };
    });

    if (dm.innerW >= 1024 && dm.mastHeight > 64) {
      failures.push(`DM Director Mast height=${dm.mastHeight.toFixed(1)}px (> 64px)`);
    }
    if (dm.innerW >= 1024 && (dm.stageWidth < 0.85 * dm.innerW || dm.stageHeight < 0.75 * dm.innerH)) {
      failures.push(`DM Tactical Stage not full-bleed (${dm.stageWidth.toFixed(0)}x${dm.stageHeight.toFixed(0)} vs ${dm.innerW}x${dm.innerH})`);
    }
    if (dm.heroes < 1 || dm.enemies < 1) {
      failures.push(`DM Tactical Stage missing standees (heroes=${dm.heroes}, enemies=${dm.enemies})`);
    }
    if (dm.tables > 0) {
      failures.push(`DM Commander's War Table renders ${dm.tables} raw HTML <table> CRUD grid(s) — MUST be 0!`);
    }
    metrics.dmWarTable = dm;
  }

  if (failures.length > 0) failGate('Gate11:DossiersAndDmParity', failures, metrics);
  return { pass: true, gate: 11, metrics, failures: [] };
}

// ---------------------------------------------------------------------------
// Gate 12 — Mobile 390x844 Hostile Gate & Screenshot Capture
// ---------------------------------------------------------------------------

const GATE12_SURFACE_CONTRACTS = Object.freeze({
  lobby: {
    rootTestId: 'lobby-screen',
    requiredTouchTestIds: ['launch-tavern-ambush'],
  },
  arena: {
    rootTestId: 'player-arena',
    requiredTouchTestIds: ['end-turn-btn'],
  },
  dm: {
    rootTestId: 'dm-war-table',
    requiredTouchTestIds: ['dm-next-turn-btn', 'dm-undo-btn'],
  },
  studio: {
    rootTestId: 'character-studio',
    requiredTouchTestIds: ['studio-forge-cta'],
  },
});

export async function gate12MobileAndScreenshots(page, opts = {}) {
  const { surface = 'arena', screenshotSubDir = null, screenshotName = null, timeoutMs = 8000 } = opts;
  const contract = GATE12_SURFACE_CONTRACTS[surface];
  if (!contract) {
    failGate(
      `Gate12:Mobile(${surface})`,
      [`Unknown mobile surface "${surface}" (expected one of: ${Object.keys(GATE12_SURFACE_CONTRACTS).join(', ')})`],
      { surface }
    );
  }

  // Wait for exact contracted surface root (handles SPA/WS hydration AND rejects blank pages!)
  await assertVisible(page.getByTestId(contract.rootTestId), `Gate12:${surface}:${contract.rootTestId}`, timeoutMs);

  const vp = page.viewportSize();
  const expectedViewportW = vp?.width ?? null;
  const expectedViewportH = vp?.height ?? null;

  const audit = await page.evaluate(
    ({ surf, rootTestId, requiredTouchTestIds, expectedW, expectedH }) => {
      const docEl = document.documentElement;
      const body = document.body;
      const innerW = window.innerWidth;
      const innerH = window.innerHeight;
      const clientW = docEl.clientWidth;
      const scrollW = Math.max(docEl.scrollWidth, body ? body.scrollWidth : 0);
      const effectiveMaxW = expectedW !== null ? Math.min(expectedW, clientW || expectedW) : clientW;

      const isVisibleEl = (el) => {
        if (!el) return false;
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) < 0.05) return false;
        const r = el.getBoundingClientRect();
        return r.width >= 1 && r.height >= 1;
      };

      const rootEl = document.querySelector(`[data-testid="${rootTestId}"]`);
      const rootVisible = isVisibleEl(rootEl);

      const primaryTestIds = [
        'end-turn-btn',
        'dice-pad-btn',
        'launch-tavern-ambush',
        'studio-forge-cta',
        'dm-next-turn-btn',
        'dm-undo-btn',
        'combat-tab',
        'explore-tab',
        'social-tab',
      ];
      const smallTouchTargets = [];
      let checkedTouchTargets = 0;
      const seenTargets = new Set();

      for (const tid of primaryTestIds) {
        const sel = `[data-testid="${tid}"]`;
        for (const el of document.querySelectorAll(sel)) {
          if (!isVisibleEl(el)) continue;
          const r = el.getBoundingClientRect();
          seenTargets.add(tid);
          checkedTouchTargets++;
          if (r.width < 44 || r.height < 44) {
            smallTouchTargets.push({ sel, width: Number(r.width.toFixed(1)), height: Number(r.height.toFixed(1)) });
          }
        }
      }

      const missingRequiredTargets = requiredTouchTestIds.filter((tid) => !seenTargets.has(tid));

      let stageTop = null;
      if (surf === 'arena') {
        const mat = document.querySelector('[data-testid="arena-mat-canvas"]');
        stageTop = mat && isVisibleEl(mat) ? mat.getBoundingClientRect().top : null;
      }

      let studioBarBottom = null;
      if (surf === 'studio') {
        const bar = document.querySelector('[data-testid="studio-mobile-statbar"]');
        studioBarBottom = bar && isVisibleEl(bar) ? bar.getBoundingClientRect().bottom : null;
      }

      return {
        innerW,
        innerH,
        clientW,
        expectedW,
        expectedH,
        effectiveMaxW,
        scrollW,
        rootVisible,
        checkedTouchTargets,
        missingRequiredTargets,
        smallTouchTargets,
        stageTop,
        studioBarBottom,
      };
    },
    {
      surf: surface,
      rootTestId: contract.rootTestId,
      requiredTouchTestIds: contract.requiredTouchTestIds,
      expectedW: expectedViewportW,
      expectedH: expectedViewportH,
    }
  );

  const failures = [];
  if (!audit.rootVisible) {
    failures.push(`Mobile [${surface}] surface root [data-testid="${contract.rootTestId}"] is missing or hidden`);
  }
  if (audit.scrollW > audit.effectiveMaxW) {
    failures.push(
      `Mobile [${surface}] horizontal overflow: maxScrollWidth=${audit.scrollW} > allowedWidth=${audit.effectiveMaxW} (expectedViewportW=${audit.expectedW}, clientWidth=${audit.clientW}, innerWidth=${audit.innerW})`
    );
  }
  if (audit.expectedW !== null && audit.innerW > audit.expectedW) {
    failures.push(
      `Mobile [${surface}] layout viewport expanded past device width: window.innerWidth=${audit.innerW} > viewportWidth=${audit.expectedW} (horizontal overflow or missing viewport meta under isMobile)`
    );
  }
  if (audit.missingRequiredTargets.length > 0) {
    failures.push(
      `Mobile [${surface}] missing required visible primary touch target(s): ${audit.missingRequiredTargets.join(', ')}`
    );
  }
  if (audit.checkedTouchTargets < 1) {
    failures.push(`Mobile [${surface}] measured 0 visible primary touch targets (expected >= 1)`);
  }
  if (audit.smallTouchTargets.length > 0) {
    failures.push(`Mobile [${surface}] primary touch targets below 44x44px: ${JSON.stringify(audit.smallTouchTargets)}`);
  }
  if (surface === 'arena' && (audit.stageTop === null || audit.stageTop >= 160)) {
    failures.push(`Mobile [arena] stage not above the fold (arena-mat-canvas top=${audit.stageTop})`);
  }
  const targetH = audit.expectedH ?? audit.innerH;
  if (surface === 'studio' && (audit.studioBarBottom === null || audit.studioBarBottom < targetH - 10 || audit.studioBarBottom > targetH + 4)) {
    failures.push(`Mobile [studio] sticky bottom statbar not pinned cleanly (bottom=${audit.studioBarBottom}, viewportH=${targetH})`);
  }

  let savedScreenshot = null;
  if (screenshotSubDir && screenshotName) {
    savedScreenshot = await captureScreenshot(page, screenshotSubDir, screenshotName);
  }

  const metrics = {
    surface,
    viewport: `${audit.innerW}x${audit.innerH}`,
    expectedViewportW: audit.expectedW,
    clientWidth: audit.clientW,
    scrollWidth: audit.scrollW,
    checkedTouchTargets: audit.checkedTouchTargets,
    smallTouchTargets: audit.smallTouchTargets.length,
    savedScreenshot,
  };
  if (failures.length > 0) failGate(`Gate12:Mobile(${surface})`, failures, metrics);
  return { pass: true, gate: 12, metrics, failures: [] };
}
