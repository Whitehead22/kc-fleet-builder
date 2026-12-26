import { getEquipmentById, type MasterDataCatalog } from '../data/masterData';
import {
  calculateFleetSpeed,
  type FleetCandidatePlan,
  type VerifiedFleetCandidate,
} from '../engine';
import {
  PNG_META_KEY_COMMENT,
  PNG_META_KEY_DECKBUILDER,
  PNG_META_KEY_SIMULATOR,
  embedPngTextChunks,
} from '../engine/export/pngMetadata';
import type { OwnedEquipment } from '../types/domain';

export interface RenderFleetImageParams {
  readonly verified: VerifiedFleetCandidate;
  readonly catalog: MasterDataCatalog | null;
  readonly simulatorJson: string;
  readonly deckBuilderJson: string;
  readonly highlightTitle?: string;
}

function formatPct(rate: number): string {
  const clamped = Math.max(0, Math.min(1, rate));
  return `${(clamped * 100).toFixed(1)}%`;
}

function formatEquipText(
  eq: OwnedEquipment,
  catalog: MasterDataCatalog | null,
  slotSize?: number,
  isEx = false,
): string {
  const name = catalog
    ? (getEquipmentById(catalog, eq.masterId)?.name ?? `#${eq.masterId}`)
    : `#${eq.masterId}`;
  const parts: string[] = [];
  if (isEx) {
    parts.push('Ex:');
  } else if (slotSize !== undefined && slotSize > 0) {
    parts.push(`[${slotSize}]`);
  }
  parts.push(name);
  if (eq.stars > 0) parts.push(`★${eq.stars}`);
  if (eq.ace > 0) parts.push(`>>${eq.ace}`);
  return parts.join(' ');
}

function formatRouteSummary(candidate: FleetCandidatePlan): string {
  const routes = candidate.routing.routes;
  const bossRoutes = routes
    .filter((r) => r.reachedBoss)
    .sort((a, b) => b.probability - a.probability);
  const chosen =
    bossRoutes[0] ?? [...routes].sort((a, b) => b.probability - a.probability)[0];
  if (!chosen) return 'No route trace';
  const trimmed = chosen.path.filter((node) => !node.startsWith('START'));
  const display = trimmed.length > 0 ? trimmed : chosen.path;
  const path = display
    .map((n, i) => (i === display.length - 1 && chosen.reachedBoss ? `${n} (Boss)` : n))
    .join(' → ');
  return `${path} (${formatPct(chosen.probability)})`;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function truncateText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let trimmed = text;
  while (trimmed.length > 3 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
    trimmed = trimmed.slice(0, -1);
  }
  return `${trimmed}…`;
}

export function buildFleetImageFilename(candidate: FleetCandidatePlan): string {
  const rawSlug = candidate.archetypeId
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return `kc-fleet-${candidate.mapId}-${rawSlug || 'export'}.png`;
}

/**
 * Renders a high-DPI PNG fleet card on an offscreen HTML5 canvas and embeds
 * the exact KanColle-Replay Simulator JSON and DeckBuilder v4 JSON inside
 * standard PNG `iTXt` metadata chunks (`kc-simulator-json`, `kc-deckbuilder-json`).
 */
export async function renderFleetCardPngWithMetadata(
  params: RenderFleetImageParams,
): Promise<Blob> {
  const { verified, catalog, simulatorJson, deckBuilderJson, highlightTitle } = params;
  const { candidate, simulation } = verified;

  const WIDTH = 1040;
  const PAD = 28;
  const INNER_W = WIDTH - PAD * 2;
  const SCALE = 2;

  const FONT_SANS = 'Inter, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  const FONT_MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

  // Pre-layout ship equipment pills to compute exact canvas height
  const measureCanvas = document.createElement('canvas');
  const mCtx = measureCanvas.getContext('2d');
  if (!mCtx) {
    throw new Error('Unable to initialize 2D canvas context for PNG export.');
  }
  mCtx.font = `500 12px ${FONT_SANS}`;

  interface PillItem {
    text: string;
    isEx: boolean;
    width: number;
  }
  interface ShipLayout {
    rows: PillItem[][];
    boxHeight: number;
  }

  const pillMaxRowW = INNER_W - 28;
  const shipLayouts: ShipLayout[] = candidate.ships.map((shipPlan) => {
    const pills: PillItem[] = [];
    shipPlan.slots.forEach((eq, idx) => {
      if (!eq) return;
      const slotSize = shipPlan.masterShip.slots[idx] ?? 0;
      const text = formatEquipText(eq, catalog, slotSize, false);
      const w = Math.min(pillMaxRowW, Math.ceil(mCtx.measureText(text).width) + 18);
      pills.push({ text, isEx: false, width: w });
    });
    if (shipPlan.exSlot) {
      const text = formatEquipText(shipPlan.exSlot, catalog, 0, true);
      const w = Math.min(pillMaxRowW, Math.ceil(mCtx.measureText(text).width) + 18);
      pills.push({ text, isEx: true, width: w });
    }
    if (pills.length === 0) {
      const text = 'No equipment';
      pills.push({ text, isEx: false, width: Math.ceil(mCtx.measureText(text).width) + 18 });
    }

    const rows: PillItem[][] = [];
    let currentRow: PillItem[] = [];
    let rowW = 0;
    for (const pill of pills) {
      const gap = currentRow.length > 0 ? 6 : 0;
      if (currentRow.length > 0 && rowW + gap + pill.width > pillMaxRowW) {
        rows.push(currentRow);
        currentRow = [pill];
        rowW = pill.width;
      } else {
        currentRow.push(pill);
        rowW += gap + pill.width;
      }
    }
    if (currentRow.length > 0) rows.push(currentRow);

    // Header line (26px) + rows * 28px + padding (18px)
    const boxHeight = 44 + rows.length * 28;
    return { rows, boxHeight };
  });

  const hasLbas = Boolean(candidate.lbasPlan && candidate.lbasPlan.squadrons.length > 0);
  const hasSupport = Boolean(
    candidate.supportPlans?.fleetSupportN || candidate.supportPlans?.fleetSupportB,
  );
  const extraBannerH = hasLbas || hasSupport ? 34 : 0;
  const shipsTotalH = shipLayouts.reduce((sum, l) => sum + l.boxHeight + 8, 0);
  const HEIGHT = 268 + extraBannerH + shipsTotalH + 40;

  const canvas = document.createElement('canvas');
  canvas.width = WIDTH * SCALE;
  canvas.height = HEIGHT * SCALE;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Unable to acquire 2D canvas context for PNG rendering.');
  }
  ctx.scale(SCALE, SCALE);

  // Background
  ctx.fillStyle = '#09101f';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  // Outer card frame
  drawRoundedRect(ctx, 12, 12, WIDTH - 24, HEIGHT - 24, 14);
  ctx.fillStyle = '#111827';
  ctx.fill();
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  let y = PAD + 6;

  // Eyebrow + Runs
  ctx.font = `700 11px ${FONT_SANS}`;
  ctx.fillStyle = '#38bdf8';
  ctx.fillText(`KC FLEET BUILDER  ·  WORLD ${candidate.mapId}`, PAD, y);

  ctx.font = `600 12px ${FONT_MONO}`;
  ctx.fillStyle = '#94a3b8';
  const runsText = `${simulation.runs.toLocaleString()} sim runs`;
  const runsW = ctx.measureText(runsText).width;
  ctx.fillText(runsText, WIDTH - PAD - runsW, y);
  y += 26;

  // Title
  ctx.font = `700 20px ${FONT_SANS}`;
  ctx.fillStyle = '#f8fafc';
  const titleText = highlightTitle ?? candidate.archetypeLabel;
  ctx.fillText(truncateText(ctx, titleText, INNER_W), PAD, y);
  y += 20;

  if (highlightTitle) {
    ctx.font = `500 13px ${FONT_SANS}`;
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(truncateText(ctx, candidate.archetypeLabel, INNER_W), PAD, y);
    y += 16;
  } else {
    y += 6;
  }

  // Divider
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(PAD, y);
  ctx.lineTo(WIDTH - PAD, y);
  ctx.stroke();
  y += 14;

  // KPI Strip (5 cards)
  const kpis = [
    { label: 'BOSS S-RANK', value: formatPct(simulation.bossSRankRate), color: '#fde047' },
    { label: 'BOSS CLEAR', value: formatPct(simulation.bossClearRate), color: '#7dd3fc' },
    { label: 'BOSS REACH', value: formatPct(simulation.bossReachRate), color: '#f8fafc' },
    { label: 'RETREAT', value: formatPct(simulation.retreatRate), color: '#fca5a5' },
    {
      label: 'AVG COST (F / A / B / BKT)',
      value: `${Math.round(simulation.avgFuel)} / ${Math.round(simulation.avgAmmo)} / ${Math.round(simulation.avgBauxite)} / ${simulation.avgBuckets.toFixed(2)}`,
      color: '#6ee7b7',
    },
  ];
  const kpiGap = 10;
  const smallKpiW = 148;
  const wideKpiW = INNER_W - smallKpiW * 4 - kpiGap * 4;
  let kx = PAD;
  for (let i = 0; i < kpis.length; i += 1) {
    const kpi = kpis[i]!;
    const kw = i === 4 ? wideKpiW : smallKpiW;
    drawRoundedRect(ctx, kx, y, kw, 54, 8);
    ctx.fillStyle = '#0f172a';
    ctx.fill();
    ctx.strokeStyle = '#1e293b';
    ctx.stroke();

    ctx.font = `600 10px ${FONT_SANS}`;
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(kpi.label, kx + 10, y + 18);

    ctx.font = `700 17px ${FONT_MONO}`;
    ctx.fillStyle = kpi.color;
    ctx.fillText(truncateText(ctx, kpi.value, kw - 20), kx + 10, y + 41);

    kx += kw + kpiGap;
  }
  y += 66;

  // Tactical Info Bar
  const speedLabel = calculateFleetSpeed([candidate.fleetSpeed]).label;
  const routeText = formatRouteSummary(candidate);
  const airText =
    candidate.targetAirPower > 0
      ? `${candidate.totalFighterPower} / ${candidate.targetAirPower} target`
      : `${candidate.totalFighterPower}`;
  const losText = `Cn=1 ${candidate.losByCn[1].toFixed(1)} · Cn=2 ${candidate.losByCn[2].toFixed(1)}`;
  const tacticalLine = `Route: ${routeText}   |   Air Power: ${airText}   |   e33 LoS: ${losText}   |   Speed: ${speedLabel}`;

  drawRoundedRect(ctx, PAD, y, INNER_W, 34, 8);
  ctx.fillStyle = '#0f172a';
  ctx.fill();
  ctx.strokeStyle = '#1e293b';
  ctx.stroke();

  ctx.font = `600 12px ${FONT_SANS}`;
  ctx.fillStyle = '#cbd5e1';
  ctx.fillText(truncateText(ctx, tacticalLine, INNER_W - 24), PAD + 12, y + 21);
  y += 44;

  // Optional LBAS / Support summary line
  if (hasLbas || hasSupport) {
    const parts: string[] = [];
    if (candidate.lbasPlan && candidate.lbasPlan.squadrons.length > 0) {
      const basesText = candidate.lbasPlan.squadrons
        .map((sq) => `Base ${sq.baseIndex} (${sq.targetNodes.join('/')}, FP ${sq.fighterPower}, R${sq.radius})`)
        .join(' · ');
      parts.push(`LBAS: ${basesText}`);
    }
    if (candidate.supportPlans?.fleetSupportN) {
      parts.push(`Node Support (${candidate.supportPlans.fleetSupportN.ships.length} ships)`);
    }
    if (candidate.supportPlans?.fleetSupportB) {
      parts.push(`Boss Support (${candidate.supportPlans.fleetSupportB.ships.length} ships)`);
    }
    drawRoundedRect(ctx, PAD, y, INNER_W, 28, 7);
    ctx.fillStyle = 'rgba(56, 189, 248, 0.08)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.25)';
    ctx.stroke();

    ctx.font = `600 11px ${FONT_SANS}`;
    ctx.fillStyle = '#7dd3fc';
    ctx.fillText(truncateText(ctx, parts.join('   |   '), INNER_W - 20), PAD + 10, y + 18);
    y += 36;
  }

  // Ships
  candidate.ships.forEach((shipPlan, shipIdx) => {
    const layout = shipLayouts[shipIdx]!;
    drawRoundedRect(ctx, PAD, y, INNER_W, layout.boxHeight, 9);
    ctx.fillStyle = '#0f172a';
    ctx.fill();
    ctx.strokeStyle = '#1e293b';
    ctx.stroke();

    // Ship slot circle
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.arc(PAD + 20, y + 20, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = `700 11px ${FONT_MONO}`;
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(String(shipIdx + 1), PAD + 16.5, y + 24);

    // Ship Name
    ctx.font = `700 14px ${FONT_SANS}`;
    ctx.fillStyle = '#f8fafc';
    const shipName = shipPlan.masterShip.name;
    ctx.fillText(shipName, PAD + 38, y + 24);
    let badgeX = PAD + 38 + ctx.measureText(shipName).width + 10;

    // Ship Type badge
    const typeText = shipPlan.masterShip.type;
    ctx.font = `700 11px ${FONT_SANS}`;
    const typeW = ctx.measureText(typeText).width + 12;
    drawRoundedRect(ctx, badgeX, y + 11, typeW, 18, 4);
    ctx.fillStyle = '#1e293b';
    ctx.fill();
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText(typeText, badgeX + 6, y + 23.5);
    badgeX += typeW + 8;

    // Level
    ctx.font = `600 12px ${FONT_MONO}`;
    ctx.fillStyle = '#94a3b8';
    const lvText = `Lv.${shipPlan.ownedShip.level}`;
    ctx.fillText(lvText, badgeX, y + 24);
    badgeX += ctx.measureText(lvText).width + 10;

    // OASW / AACI badges
    if (shipPlan.canOasw) {
      const tag = 'OASW';
      ctx.font = `700 10px ${FONT_SANS}`;
      const tw = ctx.measureText(tag).width + 12;
      drawRoundedRect(ctx, badgeX, y + 11, tw, 18, 9);
      ctx.fillStyle = 'rgba(16, 185, 129, 0.2)';
      ctx.fill();
      ctx.fillStyle = '#6ee7b7';
      ctx.fillText(tag, badgeX + 6, y + 23.5);
      badgeX += tw + 6;
    }
    if (shipPlan.aaciTypes.length > 0) {
      const tag = `AACI #${shipPlan.aaciTypes[0]}`;
      ctx.font = `700 10px ${FONT_SANS}`;
      const tw = ctx.measureText(tag).width + 12;
      drawRoundedRect(ctx, badgeX, y + 11, tw, 18, 9);
      ctx.fillStyle = 'rgba(245, 158, 11, 0.2)';
      ctx.fill();
      ctx.fillStyle = '#fcd34d';
      ctx.fillText(tag, badgeX + 6, y + 23.5);
    }

    // Role pill (right-aligned)
    ctx.font = `700 11px ${FONT_SANS}`;
    const roleW = ctx.measureText(shipPlan.role).width + 14;
    drawRoundedRect(ctx, WIDTH - PAD - 12 - roleW, y + 11, roleW, 18, 9);
    ctx.fillStyle = 'rgba(56, 189, 248, 0.16)';
    ctx.fill();
    ctx.fillStyle = '#7dd3fc';
    ctx.fillText(shipPlan.role, WIDTH - PAD - 12 - roleW + 7, y + 23.5);

    // Equipment rows
    let py = y + 36;
    ctx.font = `500 12px ${FONT_SANS}`;
    for (const row of layout.rows) {
      let px = PAD + 14;
      for (const pill of row) {
        drawRoundedRect(ctx, px, py, pill.width, 22, 5);
        ctx.fillStyle = pill.isEx ? 'rgba(168, 85, 247, 0.14)' : '#172033';
        ctx.fill();
        ctx.strokeStyle = pill.isEx ? 'rgba(192, 132, 252, 0.45)' : '#293548';
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.fillStyle = pill.isEx ? '#e9d5ff' : '#e2e8f0';
        ctx.fillText(truncateText(ctx, pill.text, pill.width - 14), px + 8, py + 15);
        px += pill.width + 6;
      }
      py += 28;
    }

    y += layout.boxHeight + 8;
  });

  // Footer
  ctx.font = `500 11px ${FONT_MONO}`;
  ctx.fillStyle = '#64748b';
  ctx.fillText(
    `PNG Metadata Embedded: ${PNG_META_KEY_SIMULATOR} · ${PNG_META_KEY_DECKBUILDER}`,
    PAD,
    HEIGHT - 22,
  );

  const rawBlob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Canvas PNG export failed.'));
    }, 'image/png');
  });

  const rawBytes = new Uint8Array(await rawBlob.arrayBuffer());
  const enrichedBytes = embedPngTextChunks(rawBytes, {
    [PNG_META_KEY_SIMULATOR]: simulatorJson,
    [PNG_META_KEY_DECKBUILDER]: deckBuilderJson,
    [PNG_META_KEY_COMMENT]: `KC Fleet Builder — World ${candidate.mapId} (${candidate.archetypeLabel}). Full KanColle-Replay Simulator JSON is embedded in PNG iTXt chunk "${PNG_META_KEY_SIMULATOR}".`,
  });

  return new Blob([enrichedBytes.buffer as ArrayBuffer], { type: 'image/png' });
}

export function triggerBrowserDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
