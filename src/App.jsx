import React, { useState, useMemo, useEffect, useRef, createContext, useContext } from "react";
import { doc, collection, onSnapshot, setDoc } from "firebase/firestore";
import { db } from "./firebaseConfig";

/* ============================================================
   保育園送迎タイムライン — MVP
   ============================================================ */

const FONT_IMPORT_URL =
  "https://fonts.googleapis.com/css2?family=Zen+Kaku+Gothic+New:wght@400;500;700;900&family=JetBrains+Mono:wght@400;500;700&display=swap";

const DEFAULT_PERSON_META = {
  yuri: { name: "ゆり", color: "#3568E0" },
  yuya: { name: "悠也", color: "#1E9C74" },
};
const GENDER = { yuri: "female", yuya: "male" };

const EVENT_PALETTE = ["#E8863A", "#8B5CF6", "#CA8A04", "#14B8A6", "#DB2777", "#6366F1", "#059669", "#EA580C"];
const FREE_COLOR = "#ECEBE7";
const FREE_TEXT = "#A7A39C";
const INK = "#1B1D22";
const BOARD_BG = "#F6F5F2";
const LINE = "#DEDCD5";

const TYPE_META = {
  office: { label: "出社" },
  commute: { label: "通勤" },
  wfh: { label: "在宅勤務" },
  event: { label: "イベント" },
  dropoff: { label: "送り" },
  pickup: { label: "迎え" },
};

const TL_START = 7 * 60;
const TL_END = 21 * 60;
const TL_SPAN = TL_END - TL_START;
const DAY_MIN = 24 * 60;
const AXIS_W = 44;
const TIME_PROPS = { step: 300, min: "07:00", max: "21:00" };
const HOURS_RANGE = Array.from({ length: 15 }, (_, i) => 7 + i);
const MIN_STEPS = Array.from({ length: 12 }, (_, i) => i * 5);
const WHEEL_ITEM_H = 34;

const pad2 = (n) => String(n).padStart(2, "0");
const toHM = (min) => `${pad2(Math.floor(min / 60))}:${pad2(min % 60)}`;
const toMin = (hm) => {
  const [h, m] = hm.split(":").map(Number);
  return h * 60 + m;
};
const dateKey = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const addDays = (d, n) => { const nd = new Date(d); nd.setDate(nd.getDate() + n); return nd; };
const startOfWeekMon = (d) => {
  const nd = new Date(d);
  const day = nd.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  nd.setDate(nd.getDate() + diff);
  nd.setHours(0, 0, 0, 0);
  return nd;
};
const weekdayJP = ["日", "月", "火", "水", "木", "金", "土"];
const uid = () => Math.random().toString(36).slice(2, 10);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const pct = (min) => ((clamp(min, TL_START, TL_END) - TL_START) / TL_SPAN) * 100;
const clampTimeStr = (hm) => toHM(clamp(toMin(hm), TL_START, TL_END));
const colGeom = (colIndex) =>
  colIndex === 0 ? { left: "0", width: `calc(50% - ${AXIS_W / 2}px)` } : { left: `calc(50% + ${AXIS_W / 2}px)`, width: `calc(50% - ${AXIS_W / 2}px)` };

function hexToRgb(hex) {
  const h = hex.replace("#", "");
  const v = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  const num = parseInt(v, 16);
  return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
}
function rgba(hex, a) { const { r, g, b } = hexToRgb(hex); return `rgba(${r},${g},${b},${a})`; }
function mixWithBg(hex, a, bgHex) {
  const c = hexToRgb(hex), bg = hexToRgb(bgHex);
  const r = Math.round(bg.r * (1 - a) + c.r * a);
  const g = Math.round(bg.g * (1 - a) + c.g * a);
  const b = Math.round(bg.b * (1 - a) + c.b * a);
  return `rgb(${r},${g},${b})`;
}
function darken(hex, amt) {
  const c = hexToRgb(hex);
  const r = Math.round(c.r * (1 - amt)), g = Math.round(c.g * (1 - amt)), b = Math.round(c.b * (1 - amt));
  return `rgb(${r},${g},${b})`;
}
function colorDistance(hexA, hexB) {
  const a = hexToRgb(hexA), b = hexToRgb(hexB);
  return Math.sqrt((a.r - b.r) ** 2 + (a.g - b.g) ** 2 + (a.b - b.b) ** 2);
}
// pick the palette color that stays most distinguishable from both people's current colors
function pickEventColor(colorA, colorB) {
  let best = EVENT_PALETTE[0], bestScore = -1;
  for (const c of EVENT_PALETTE) {
    const score = Math.min(colorDistance(c, colorA), colorDistance(c, colorB));
    if (score > bestScore) { bestScore = score; best = c; }
  }
  return best;
}

const PersonMetaContext = createContext(null);
function usePerson(id) {
  const meta = useContext(PersonMetaContext);
  const m = meta[id];
  return { id, name: m.name, color: m.color, light: mixWithBg(m.color, 0.16, BOARD_BG), dim: mixWithBg(m.color, 0.55, BOARD_BG) };
}
function usePersonSafe(id) {
  const meta = useContext(PersonMetaContext);
  if (!id) return null;
  const m = meta[id];
  return { id, name: m.name, color: m.color, light: mixWithBg(m.color, 0.16, BOARD_BG), dim: mixWithBg(m.color, 0.55, BOARD_BG) };
}
// event color auto-picked to stay distinguishable from whatever yuri/yuya colors are set to
function useEventColor() {
  const meta = useContext(PersonMetaContext);
  const base = pickEventColor(meta.yuri.color, meta.yuya.color);
  return { color: base, light: mixWithBg(base, 0.16, BOARD_BG), text: darken(base, 0.32) };
}

const defaultSettings = () => ({
  yuri: { officeStart: "09:00", officeEnd: "17:00", commuteBefore: 30, commuteAfter: 30, homeStart: "09:00", homeEnd: "17:00", dropoff: "08:15", pickup: "17:30" },
  yuya: { officeStart: "09:30", officeEnd: "18:30", commuteBefore: 40, commuteAfter: 40, homeStart: "09:30", homeEnd: "18:30", dropoff: "08:15", pickup: "17:30" },
});
const defaultShared = () => ({ dropoffDuration: 30, pickupDuration: 30 });

/* ---------- schedule helpers ---------- */

function addBlockPlain(blocks, block) {
  return [...blocks, { ...block, id: block.id || uid() }];
}
function healAdjacent(blocks, person, start, end) {
  const before = blocks.find((b) => b.person === person && b.end === start && b.type !== "dropoff" && b.type !== "pickup");
  const after = blocks.find((b) => b.person === person && b.start === end && b.type !== "dropoff" && b.type !== "pickup");
  if (before && after && before.id !== after.id && before.type === after.type && (before.groupId || null) === (after.groupId || null)) {
    const merged = { ...before, end: after.end };
    return blocks.filter((b) => b.id !== before.id && b.id !== after.id).concat([merged]);
  }
  return blocks;
}
function removeGroupAndHeal(blocks, block) {
  let next = block.groupId ? blocks.filter((b) => b.groupId !== block.groupId) : blocks.filter((b) => b.id !== block.id);
  if (block.type === "dropoff" || block.type === "pickup") next = healAdjacent(next, block.person, block.start, block.end);
  return next;
}
function enforceExclusivity(blocks, person, type) {
  // wfh, office/commute, and events may now all coexist on the same day
  return blocks;
}
function isRangeFullyCovered(start, end, coveringBlocks) {
  const intervals = coveringBlocks
    .map((b) => [Math.max(b.start, start), Math.min(b.end, end)])
    .filter(([s, e]) => e > s)
    .sort((a, b) => a[0] - b[0]);
  let cursor = start;
  for (const [s, e] of intervals) {
    if (s > cursor) return false;
    cursor = Math.max(cursor, e);
  }
  return cursor >= end;
}
// if everything except the commute buffers is covered by other schedules, the commute is pointless — drop it
function cleanupOrphanCommute(blocks) {
  const groupIds = new Set(blocks.filter((b) => b.groupId).map((b) => b.groupId));
  let next = blocks;
  groupIds.forEach((gid) => {
    const office = next.find((b) => b.groupId === gid && b.type === "office");
    if (!office) return;
    const others = next.filter((b) => b.person === office.person && b.groupId !== gid && (b.type === "dropoff" || b.type === "pickup" || b.type === "event"));
    if (isRangeFullyCovered(office.start, office.end, others)) {
      next = next.filter((b) => !(b.groupId === gid && b.type === "commute"));
    }
  });
  return next;
}
function applyPayload(blocks, payload) {
  let next = blocks;
  if (payload.removeGroupOf) next = removeGroupAndHeal(next, payload.removeGroupOf);
  for (const nb of payload.newBlocks) {
    next = enforceExclusivity(next, nb.person, nb.type);
    if (nb.type === "dropoff" || nb.type === "pickup") {
      const existing = next.find((b) => b.type === nb.type);
      if (existing) next = removeGroupAndHeal(next, existing);
    }
    next = addBlockPlain(next, nb);
  }
  return cleanupOrphanCommute(next);
}
function genOfficeBlocks(personId, s, groupId) {
  const officeStart = toMin(s.officeStart);
  const officeEnd = toMin(s.officeEnd);
  const blocks = [];
  if (s.commuteBefore > 0) blocks.push({ person: personId, type: "commute", start: officeStart - s.commuteBefore, end: officeStart, groupId });
  blocks.push({ person: personId, type: "office", start: officeStart, end: officeEnd, groupId });
  if (s.commuteAfter > 0) blocks.push({ person: personId, type: "commute", start: officeEnd, end: officeEnd + s.commuteAfter, groupId });
  return blocks;
}
function genWfhBlock(personId, s) { return [{ person: personId, type: "wfh", start: toMin(s.homeStart), end: toMin(s.homeEnd) }]; }
function quickAssign(inCharge, settings, shared) {
  const otherId = inCharge === "yuri" ? "yuya" : "yuri";
  const s1 = settings[inCharge], s2 = settings[otherId];
  let blocks = [];
  blocks = blocks.concat(genWfhBlock(inCharge, s1));
  blocks.push({ person: inCharge, type: "dropoff", start: toMin(s1.dropoff), end: toMin(s1.dropoff) + shared.dropoffDuration });
  blocks.push({ person: inCharge, type: "pickup", start: toMin(s1.pickup), end: toMin(s1.pickup) + shared.pickupDuration });
  blocks = blocks.concat(genOfficeBlocks(otherId, s2, uid()));
  return blocks;
}
function deriveQuickState(blocks) {
  const hasWfhOffice = (a, b) => blocks.some((x) => x.person === a && x.type === "wfh") && blocks.some((x) => x.person === b && x.type === "office");
  if (hasWfhOffice("yuri", "yuya")) return "yuri";
  if (hasWfhOffice("yuya", "yuri")) return "yuya";
  return null;
}

/* ---------- localStorage persistence (fast local cache, works offline) ---------- */
const STORAGE_PREFIX = "nursery-timeline:";
// a small doc for rarely-changing settings/labels/colors, plus one document
// PER DAY for schedules — this way editing one day, or editing settings,
// never overwrites another day's data (the bug behind the old single-doc design)
const CONFIG_DOC = doc(db, "nursery-timeline", "config");
const DAYS_COLLECTION = collection(db, "nursery-timeline-days");
// Firestore throws (synchronously!) if any field is `undefined` — strip those out
// before every write so a stray undefined can never crash the whole app again.
function sanitizeForFirestore(value) {
  if (Array.isArray(value)) return value.map(sanitizeForFirestore);
  if (value && typeof value === "object") {
    const out = {};
    for (const k in value) {
      if (value[k] !== undefined) out[k] = sanitizeForFirestore(value[k]);
    }
    return out;
  }
  return value;
}
function loadStored(key, fallback) {
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}
function useStoredState(key, initial) {
  const [state, setState] = useState(() => loadStored(key, initial));
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(state));
    } catch {
      // storage full or unavailable — fail silently, in-memory state still works for this session
    }
  }, [key, state]);
  return [state, setState];
}

/* ============================================================
   Drum-roll time picker (7:00-21:00, 5-min steps)
   ============================================================ */
function WheelColumn({ options, value, onChange, format }) {
  const ref = useRef(null);
  const idx = Math.max(0, options.indexOf(value));
  const timer = useRef(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const target = idx * WHEEL_ITEM_H;
    if (Math.abs(el.scrollTop - target) > WHEEL_ITEM_H / 2) el.scrollTop = target;
  }, [idx]);

  const handleScroll = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const el = ref.current;
      if (!el) return;
      const newIdx = clamp(Math.round(el.scrollTop / WHEEL_ITEM_H), 0, options.length - 1);
      el.scrollTo({ top: newIdx * WHEEL_ITEM_H, behavior: "smooth" });
      if (options[newIdx] !== value) onChange(options[newIdx]);
    }, 110);
  };

  return (
    <div ref={ref} onScroll={handleScroll} style={styles.wheelCol}>
      <div style={{ height: WHEEL_ITEM_H }} />
      {options.map((o) => (
        <div key={o} style={{ ...styles.wheelItem, fontWeight: o === value ? 900 : 500, fontSize: o === value ? 16 : 13.5, color: o === value ? INK : "#b3b0a8" }}>
          {format ? format(o) : o}
        </div>
      ))}
      <div style={{ height: WHEEL_ITEM_H }} />
    </div>
  );
}
function DrumTimePicker({ value, onChange }) {
  const [h, m] = value.split(":").map(Number);
  const minuteOptions = h >= 21 ? [0] : MIN_STEPS;
  const setTime = (nh, nm) => onChange(clampTimeStr(`${pad2(nh)}:${pad2(nm)}`));
  return (
    <div style={styles.wheelWrap}>
      <div style={styles.wheelHighlight} />
      <WheelColumn options={HOURS_RANGE} value={h} onChange={(nh) => setTime(nh, minuteOptions.includes(m) ? m : 0)} format={pad2} />
      <span style={styles.wheelColon}>:</span>
      <WheelColumn options={minuteOptions} value={minuteOptions.includes(m) ? m : 0} onChange={(nm) => setTime(h, nm)} format={pad2} />
    </div>
  );
}

/* ============================================================
   Minimal universal male / female pictogram icons
   ============================================================ */
function GenderGlyph({ gender, color, size = 16 }) {
  const common = { width: size, height: size, viewBox: "0 0 24 24", style: { flexShrink: 0, marginRight: 4, display: "block" } };
  if (gender === "female") {
    return (
      <svg {...common}>
        <path
          fill={color}
          d="M12 2C6.5 2 2 6.5 2 12v10h20V12c0-5.5-4.5-10-10-10m0 2c2.9 0 5.44 1.56 6.84 3.88c-.43.07-.88.12-1.34.12c-2.9 0-5.44-1.56-6.84-3.88c.43-.07.88-.12 1.34-.12M8.08 5.03a8.05 8.05 0 0 1-3.66 4.44a8.05 8.05 0 0 1 3.66-4.44M4 11.86c2.6-.98 4.69-2.99 5.74-5.55A10 10 0 0 0 17.5 10c.75 0 1.47-.09 2.17-.24c.21.71.33 1.46.33 2.24c0 4.41-3.59 8-8 8s-8-3.59-8-8zM4 20v-2c.57.75 1.25 1.43 2 2zm16 0h-2c.75-.57 1.43-1.25 2-2zm-6.25-7a1.25 1.25 0 1 1 2.5 0a1.25 1.25 0 0 1-2.5 0m-6 0a1.25 1.25 0 1 1 2.5 0a1.25 1.25 0 0 1-2.5 0"
        />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <path
        fill={color}
        d="M10.25 13A1.25 1.25 0 0 1 9 14.25A1.25 1.25 0 0 1 7.75 13A1.25 1.25 0 0 1 9 11.75A1.25 1.25 0 0 1 10.25 13M15 11.75A1.25 1.25 0 0 0 13.75 13A1.25 1.25 0 0 0 15 14.25A1.25 1.25 0 0 0 16.25 13A1.25 1.25 0 0 0 15 11.75m7 .25a10 10 0 0 1-10 10A10 10 0 0 1 2 12A10 10 0 0 1 12 2a10 10 0 0 1 10 10M10.66 4.12C12.06 6.44 14.6 8 17.5 8c.46 0 .91-.05 1.34-.12C17.44 5.56 14.9 4 12 4c-.46 0-.91.05-1.34.12M4.42 9.47a8.05 8.05 0 0 0 3.66-4.44a8.05 8.05 0 0 0-3.66 4.44M20 12c0-.78-.12-1.53-.33-2.24c-.7.15-1.42.24-2.17.24a10 10 0 0 1-7.76-3.69A10.02 10.02 0 0 1 4 11.86V12c0 4.41 3.59 8 8 8s8-3.59 8-8"
      />
    </svg>
  );
}
function PersonIcon({ id, color, size = 16 }) {
  return <GenderGlyph gender={GENDER[id]} color={color} size={size} />;
}

/* ============================================================
   Root component
   ============================================================ */
export default function App() {
  const [view, setView] = useState("day");
  const [current, setCurrent] = useState(() => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; });
  const [menuOpen, setMenuOpen] = useState(false);
  const [settings, setSettings] = useStoredState("settings", defaultSettings());
  const [shared, setShared] = useStoredState("shared", defaultShared());
  const [personMeta, setPersonMeta] = useStoredState("personMeta", DEFAULT_PERSON_META);
  const [dataByDate, setDataByDate] = useStoredState("dataByDate", {});
  const [editor, setEditor] = useState(null);
  const [bannerEditor, setBannerEditor] = useState(null);

  // --- cross-device sync via Firestore ---
  // config (settings/shared/personMeta) is one small doc; each day's schedule is
  // its own doc, so a change on one phone can never stomp on another day's data
  const configSkipRef = useRef(false);
  useEffect(() => {
    const unsub = onSnapshot(
      CONFIG_DOC,
      (snap) => {
        if (!snap.exists()) return;
        const data = snap.data();
        configSkipRef.current = true;
        if (data.settings) setSettings(data.settings);
        if (data.shared) setShared(data.shared);
        if (data.personMeta) setPersonMeta(data.personMeta);
      },
      () => {
        // offline, or firebaseConfig.js hasn't been filled in yet — app keeps working from local storage
      }
    );
    return unsub;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (configSkipRef.current) { configSkipRef.current = false; return; }
    const t = setTimeout(() => {
      setDoc(CONFIG_DOC, sanitizeForFirestore({ settings, shared, personMeta }), { merge: true }).catch(() => {});
    }, 300);
    return () => clearTimeout(t);
  }, [settings, shared, personMeta]);

  // guards against the bug that wiped data: don't let an empty/lagging Firestore
  // snapshot overwrite local data the very first time we connect. If Firestore has
  // nothing yet but this device already has local history, push that up instead.
  const initialLocalDataRef = useRef(dataByDate);
  const hasSeededRef = useRef(false);
  useEffect(() => {
    const unsub = onSnapshot(
      DAYS_COLLECTION,
      (snap) => {
        const next = {};
        snap.forEach((docSnap) => { next[docSnap.id] = docSnap.data().blocks || []; });

        if (!hasSeededRef.current) {
          hasSeededRef.current = true;
          const remoteEmpty = Object.keys(next).length === 0;
          const localHasData = Object.keys(initialLocalDataRef.current).length > 0;
          if (remoteEmpty && localHasData) {
            // Firestore is empty (first connection / brand new project) but this
            // device already has data — upload it instead of wiping it out.
            Object.entries(initialLocalDataRef.current).forEach(([dateKey, dayBlocks]) => {
              setDoc(doc(DAYS_COLLECTION, dateKey), sanitizeForFirestore({ blocks: dayBlocks })).catch(() => {});
            });
            return; // keep local state as-is; the writes above will trigger a fresh snapshot
          }
        }
        setDataByDate(next);
      },
      () => {
        // offline, or firebaseConfig.js hasn't been filled in yet — app keeps working from local storage
      }
    );
    return unsub;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const key = dateKey(current);
  const blocks = dataByDate[key] || [];

  // updates local state immediately (optimistic) AND writes just this one day's
  // document to Firestore — never touches any other day, so nothing else can be clobbered
  const setBlocksFor = (k, updater) => {
    setDataByDate((prev) => {
      const nextForKey = updater(prev[k] || []);
      setDoc(doc(DAYS_COLLECTION, k), sanitizeForFirestore({ blocks: nextForKey })).catch(() => {});
      return { ...prev, [k]: nextForKey };
    });
  };

  // wrap the settings/shared/personMeta setters so every explicit change writes
  // straight to Firestore at the point of the change (no reactive re-broadcast loop)
  const updateSettings = (updater) => {
    setSettings((prev) => {
      const next = typeof updater === "function" ? updater(prev) : updater;
      setDoc(CONFIG_DOC, sanitizeForFirestore({ settings: next }), { merge: true }).catch(() => {});
      return next;
    });
  };
  const updateShared = (updater) => {
    setShared((prev) => {
      const next = typeof updater === "function" ? updater(prev) : updater;
      setDoc(CONFIG_DOC, sanitizeForFirestore({ shared: next }), { merge: true }).catch(() => {});
      return next;
    });
  };
  const updatePersonMeta = (updater) => {
    setPersonMeta((prev) => {
      const next = typeof updater === "function" ? updater(prev) : updater;
      setDoc(CONFIG_DOC, sanitizeForFirestore({ personMeta: next }), { merge: true }).catch(() => {});
      return next;
    });
  };

  const handleQuickAssign = (personId) => {
    const generated = quickAssign(personId, settings, shared);
    setBlocksFor(key, () => {
      let next = [];
      for (const g of generated) next = addBlockPlain(next, g);
      return next;
    });
  };
  const handleResetDay = () => setBlocksFor(key, () => []);
  const handleSavePayload = (payload, forKey) => {
    setBlocksFor(forKey || key, (prev) => applyPayload(prev, payload));
    setEditor(null);
    setBannerEditor(null);
  };
  const handleDeleteBlock = (block, forKey) => {
    setBlocksFor(forKey || key, (prev) => removeGroupAndHeal(prev, block));
    setEditor(null);
    setBannerEditor(null);
  };
  const goToday = () => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    setCurrent(d);
    setView("day");
  };

  const pickupToday = useMemo(() => blocks.find((b) => b.type === "pickup"), [blocks]);
  const dropoffToday = useMemo(() => blocks.find((b) => b.type === "dropoff"), [blocks]);

  let activeBlockId = null, activeGroupId = null;
  if (editor && editor.mode === "edit") { activeBlockId = editor.block.id; activeGroupId = editor.block.groupId || null; }
  else if (bannerEditor) { const b = bannerEditor === "dropoff" ? dropoffToday : pickupToday; if (b) activeBlockId = b.id; }

  const swipeStart = useRef(null);
  const onBodyPointerDown = (e) => { swipeStart.current = { x: e.clientX, y: e.clientY, t: Date.now() }; };
  const onBodyPointerUp = (e) => {
    const s = swipeStart.current;
    swipeStart.current = null;
    if (!s) return;
    const dx = e.clientX - s.x, dy = e.clientY - s.y, dt = Date.now() - s.t;
    if (dt > 800 || Math.abs(dx) < 55 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
    const dir = dx < 0 ? 1 : -1;
    if (view === "day") setCurrent((d) => addDays(d, dir));
    else if (view === "week") setCurrent((d) => addDays(d, dir * 7));
    else if (view === "month") setCurrent((d) => { const nd = new Date(d); nd.setMonth(nd.getMonth() + dir, 1); return nd; });
  };

  const todayKey = dateKey(new Date());
  const isTodayContext = view === "day" && key === todayKey;

  return (
    <PersonMetaContext.Provider value={personMeta}>
      <div style={styles.appShell} className="app-shell-height">
        <style>{`
          @import url('${FONT_IMPORT_URL}');
          * { box-sizing: border-box; }
          html, body { height: 100%; margin:0; padding:0; width:100%; overflow-x:hidden; }
          #root { height:100%; width:100%; overflow-x:hidden; }
          button { font-family: inherit; cursor: pointer; }
          input, select { font-family: inherit; }
          ::-webkit-scrollbar { width: 6px; height: 6px; }
          ::-webkit-scrollbar-thumb { background: #cfcdc6; border-radius: 4px; }
          .app-shell-height { height: 100vh; height: 100dvh; }
        `}</style>

        <Header
          view={view}
          current={current}
          isTodayContext={isTodayContext}
          onPrev={() => setCurrent((d) => addDays(d, -1))}
          onNext={() => setCurrent((d) => addDays(d, 1))}
          onWeek={() => setView("week")}
          onMonth={() => setView("month")}
          onMenu={() => setMenuOpen((v) => !v)}
          onToday={goToday}
        />

        {menuOpen && (
          <Drawer onClose={() => setMenuOpen(false)} onNav={(v) => { setView(v); setMenuOpen(false); }} />
        )}

        <div style={{ ...styles.body, overflow: view === "settings" ? "auto" : "hidden" }} onPointerDown={onBodyPointerDown} onPointerUp={onBodyPointerUp}>
          {view === "day" && (
            <DayView
              blocks={blocks}
              pickupToday={pickupToday}
              dropoffToday={dropoffToday}
              quickState={deriveQuickState(blocks)}
              onQuickAssign={handleQuickAssign}
              onResetDay={handleResetDay}
              onAddClick={() => setEditor({ mode: "new", forKey: key })}
              onBlockClick={(b) => setEditor({ mode: "edit", block: b, forKey: key })}
              onOpenBanner={(type) => setBannerEditor(type)}
              activeBlockId={activeBlockId}
              activeGroupId={activeGroupId}
            />
          )}
          {view === "week" && (
            <WeekView current={current} dataByDate={dataByDate} onSelectDay={(d) => { setCurrent(d); setView("day"); }} onWeekShift={(delta) => setCurrent((d) => addDays(d, delta * 7))} />
          )}
          {view === "month" && (
            <MonthView
              current={current}
              dataByDate={dataByDate}
              onSelectDay={(d) => { setCurrent(d); setView("day"); }}
              onMonthShift={(delta) => { const nd = new Date(current); nd.setMonth(nd.getMonth() + delta, 1); setCurrent(nd); }}
            />
          )}
          {view === "settings" && (
            <SettingsView settings={settings} setSettings={updateSettings} shared={shared} setShared={updateShared} personMeta={personMeta} setPersonMeta={updatePersonMeta} />
          )}
        </div>

        {editor && (
          <Editor editor={editor} settings={settings} shared={shared} dayBlocks={blocks} onClose={() => setEditor(null)} onSave={(payload) => handleSavePayload(payload, editor.forKey)} onDelete={(block) => handleDeleteBlock(block, editor.forKey)} />
        )}
        {bannerEditor && (
          <BannerEditor type={bannerEditor} initialBlock={bannerEditor === "dropoff" ? dropoffToday : pickupToday} settings={settings} shared={shared} onClose={() => setBannerEditor(null)} onSave={(payload) => handleSavePayload(payload, key)} onDelete={(block) => handleDeleteBlock(block, key)} />
        )}
      </div>
    </PersonMetaContext.Provider>
  );
}

/* ============================================================
   Header
   ============================================================ */
function Header({ view, current, isTodayContext, onPrev, onNext, onWeek, onMonth, onMenu, onToday }) {
  const label = view === "month" ? `${current.getFullYear()}年 ${current.getMonth() + 1}月` : `${current.getMonth() + 1}月${current.getDate()}日（${weekdayJP[current.getDay()]}）`;
  return (
    <div style={styles.header}>
      <button style={styles.iconBtn} onClick={onMenu} aria-label="メニュー"><BarsIcon /></button>
      <div style={styles.headerCenter}>
        {view === "day" && <button style={styles.chevBtn} onClick={onPrev} aria-label="前日">‹</button>}
        {isTodayContext && <span style={styles.todayBadge}>今日</span>}
        <span style={styles.headerDate}>{label}</span>
        {view === "day" && <button style={styles.chevBtn} onClick={onNext} aria-label="翌日">›</button>}
      </div>
      <div style={styles.headerRight}>
        <button style={{ ...styles.pillBtn, ...(isTodayContext ? styles.pillBtnDisabled : {}) }} onClick={isTodayContext ? undefined : onToday} disabled={isTodayContext}>今日</button>
        <button style={{ ...styles.pillBtn, ...(view === "week" ? styles.pillBtnActive : {}) }} onClick={onWeek}>週</button>
        <button style={{ ...styles.pillBtn, ...(view === "month" ? styles.pillBtnActive : {}) }} onClick={onMonth}>月</button>
      </div>
    </div>
  );
}
function Drawer({ onClose, onNav }) {
  return (
    <div style={styles.drawerOverlay} onClick={onClose}>
      <div style={styles.drawer} onClick={(e) => e.stopPropagation()}>
        <button style={styles.drawerItem} onClick={() => onNav("settings")}>設定</button>
      </div>
    </div>
  );
}

/* ============================================================
   Day View
   ============================================================ */
function DayView({ blocks, pickupToday, dropoffToday, quickState, onQuickAssign, onResetDay, onAddClick, onBlockClick, onOpenBanner, activeBlockId, activeGroupId }) {
  const [confirmReset, setConfirmReset] = useState(false);
  return (
    <div style={styles.dayView}>
      <div style={styles.pickupBanner}>
        <PersonMiniInfo label="送り" block={dropoffToday} onClick={() => onOpenBanner("dropoff")} />
        <div style={styles.bannerDivider} />
        <PersonMiniInfo label="迎え" block={pickupToday} onClick={() => onOpenBanner("pickup")} />
      </div>

      <QuickButtons state={quickState} onSelect={onQuickAssign} />

      <Timeline blocks={blocks} onBlockClick={onBlockClick} activeBlockId={activeBlockId} activeGroupId={activeGroupId} />

      <div style={styles.bottomRow}>
        {!confirmReset ? (
          <button style={styles.resetLink} onClick={() => setConfirmReset(true)}>↺ この日をリセット</button>
        ) : (
          <div style={styles.resetConfirmRow}>
            <button style={styles.resetConfirmYes} onClick={() => { onResetDay(); setConfirmReset(false); }}>削除する</button>
            <button style={styles.resetConfirmNo} onClick={() => setConfirmReset(false)}>やめる</button>
          </div>
        )}
        <button style={styles.addFab} onClick={onAddClick}>＋ 予定追加</button>
      </div>
    </div>
  );
}

function PersonMiniInfo({ label, block, onClick }) {
  const person = usePersonSafe(block ? block.person : null);
  return (
    <button style={styles.pickupCol} onClick={onClick}>
      <span style={styles.pickupLabel}>{label}</span>
      <span style={styles.pickupValue}>
        {person ? (<>{person.name}<span style={styles.pickupTime}>{toHM(block.start)}</span></>) : (<span style={{ color: FREE_TEXT, fontWeight: 700, fontSize: 13 }}>未定</span>)}
      </span>
    </button>
  );
}

function QuickButtons({ state, onSelect }) {
  const yuri = usePerson("yuri");
  const yuya = usePerson("yuya");
  return (
    <div style={styles.quickRow}>
      <button style={{ ...styles.quickBtn, background: state === "yuri" ? yuri.color : yuri.light, color: state === "yuri" ? "#fff" : yuri.color }} onClick={() => onSelect("yuri")}>
        <PersonIcon id="yuri" color={state === "yuri" ? "#fff" : yuri.color} /> {yuri.name}担当
      </button>
      <button style={{ ...styles.quickBtn, background: state === "yuya" ? yuya.color : yuya.light, color: state === "yuya" ? "#fff" : yuya.color }} onClick={() => onSelect("yuya")}>
        <PersonIcon id="yuya" color={state === "yuya" ? "#fff" : yuya.color} /> {yuya.name}担当
      </button>
    </div>
  );
}

/* ---------- Timeline (center axis, real header row — no overlap) ---------- */
function Timeline({ blocks, onBlockClick, activeBlockId, activeGroupId }) {
  const hours = Array.from({ length: TL_SPAN / 60 + 1 }, (_, i) => 7 + i);
  const yuri = usePerson("yuri");
  const yuya = usePerson("yuya");
  return (
    <div style={styles.timelineWrap}>
      <div style={styles.timelineHeaderRow}>
        <ColumnChip person={yuri} colIndex={0} />
        <ColumnChip person={yuya} colIndex={1} />
      </div>
      <div style={styles.timelineTrackArea}>
        {hours.map((h) => (
          <div key={h} style={{ position: "absolute", top: `${pct(h * 60)}%`, left: 0, right: 0 }}>
            <div style={styles.hourLine} />
            <span style={styles.hourLabelCenter}>{pad2(h)}:00</span>
          </div>
        ))}
        <PersonColumn person="yuri" blocks={blocks.filter((b) => b.person === "yuri")} colIndex={0} onBlockClick={onBlockClick} activeBlockId={activeBlockId} activeGroupId={activeGroupId} />
        <PersonColumn person="yuya" blocks={blocks.filter((b) => b.person === "yuya")} colIndex={1} onBlockClick={onBlockClick} activeBlockId={activeBlockId} activeGroupId={activeGroupId} />
      </div>
    </div>
  );
}
function ColumnChip({ person, colIndex }) {
  const { left, width } = colGeom(colIndex);
  return (
    <div style={{ position: "absolute", top: 0, left, width, display: "flex", justifyContent: "center" }}>
      <span style={{ ...styles.colHeaderChip, background: person.color }}>
        <PersonIcon id={person.id} color="#fff" size={13} />
        {person.name}
      </span>
    </div>
  );
}

const LAYER_ORDER = { office: 1, commute: 1, wfh: 2, event: 2, dropoff: 3, pickup: 3 };

function PersonColumn({ person: personId, blocks, colIndex, onBlockClick, activeBlockId, activeGroupId }) {
  const person = usePerson(personId);
  const { left, width } = colGeom(colIndex);

  // free time = time not covered by ANY block, regardless of layer
  const coverage = blocks.map((b) => [b.start, b.end]).sort((a, b) => a[0] - b[0]);
  const freeSegs = [];
  let cursor = 0;
  for (const [s, e] of coverage) {
    if (s > cursor) freeSegs.push({ type: "free", start: cursor, end: s });
    cursor = Math.max(cursor, e);
  }
  if (cursor < DAY_MIN) freeSegs.push({ type: "free", start: cursor, end: DAY_MIN });

  // draw lowest layer first so higher layers (dropoff/pickup/event) visually sit on top
  const renderList = [...freeSegs, ...blocks]
    .filter((s) => s.end > TL_START && s.start < TL_END)
    .map((s) => ({ ...s, layer: LAYER_ORDER[s.type] ?? 0 }))
    .sort((a, b) => a.layer - b.layer || a.start - b.start);

  const anySelected = activeBlockId != null;

  return (
    <div style={{ position: "absolute", top: 0, left, width, height: "100%" }}>
      {renderList.map((seg, i) => {
        const selected = seg.id && (seg.id === activeBlockId || (seg.groupId && seg.groupId === activeGroupId));
        const clickable = seg.id && seg.type !== "commute";
        let squareTop = false, squareBottom = false;
        if (seg.groupId) {
          const siblings = blocks.filter((b) => b.groupId === seg.groupId);
          squareTop = siblings.some((b) => b.end === seg.start);
          squareBottom = siblings.some((b) => b.start === seg.end);
        }
        return (
          <Block key={seg.id || `free-${i}`} seg={seg} person={person} selected={selected} dimmed={anySelected && !selected && seg.type !== "free"} squareTop={squareTop} squareBottom={squareBottom} onClick={clickable ? () => onBlockClick(seg) : undefined} />
        );
      })}
    </div>
  );
}

function Block({ seg, person, onClick, selected, dimmed, squareTop, squareBottom }) {
  const top = pct(seg.start);
  const height = Math.max(pct(seg.end) - pct(seg.start), 1.2);
  const isFree = seg.type === "free", isEvent = seg.type === "event", isCommute = seg.type === "commute";
  const isDropPick = seg.type === "dropoff" || seg.type === "pickup", isWfh = seg.type === "wfh";

  const ev = useEventColor();
  let bg = person.color, textColor = "#fff", border = "none", pattern = null;
  if (isFree) { bg = FREE_COLOR; textColor = FREE_TEXT; }
  else if (isEvent) { bg = ev.light; textColor = ev.text; border = `1.5px solid ${ev.color}`; }
  else if (isWfh) { bg = person.light; textColor = person.color; }
  else if (isCommute) { pattern = `repeating-linear-gradient(45deg, ${person.color}, ${person.color} 4px, ${person.dim} 4px, ${person.dim} 8px)`; }
  else if (isDropPick) { bg = person.color; border = "2px solid #fff"; }

  const baseR = isDropPick ? 10 : 7;
  const rTop = squareTop ? 0 : baseR, rBottom = squareBottom ? 0 : baseR;
  const showText = isDropPick || height >= 3.2;
  const layerZ = LAYER_ORDER[seg.type] ?? 0;

  return (
    <div
      onClick={onClick}
      style={{
        position: "absolute", top: `${top}%`, height: `${height}%`, left: 5, right: 5,
        borderRadius: `${rTop}px ${rTop}px ${rBottom}px ${rBottom}px`,
        background: pattern || bg, color: textColor, border,
        boxShadow: selected ? `0 0 0 3px ${INK}, 0 6px 16px rgba(0,0,0,0.28)` : isDropPick ? "0 2px 6px rgba(0,0,0,0.18)" : "none",
        display: "flex", alignItems: "center", gap: 4, padding: "0 7px", fontSize: 10.5,
        fontWeight: isDropPick ? 700 : 500, overflow: "hidden", cursor: onClick ? "pointer" : "default",
        opacity: dimmed ? 0.4 : 1, transform: selected ? "scale(1.03)" : "scale(1)",
        transition: "opacity 0.2s, transform 0.2s, box-shadow 0.2s",
        zIndex: selected ? 50 : layerZ * 10 + 1,
      }}
      title={isFree ? "自由時間" : `${TYPE_META[seg.type]?.label || ""} ${toHM(seg.start)}-${toHM(seg.end)}`}
    >
      {showText && <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{seg.type === "event" ? seg.label || "イベント" : TYPE_META[seg.type]?.label || "自由時間"}</span>}
    </div>
  );
}

/* ============================================================
   Shared mini timeline (Week + Month) — matches day-view styling
   ============================================================ */
function MiniPersonTrack({ blocks, pid, meta }) {
  const ev = useEventColor();
  const list = blocks.filter((b) => b.person === pid && b.end > TL_START && b.start < TL_END).sort((a, b) => a.start - b.start);
  const p = meta[pid];
  return (
    <div style={styles.miniTrack}>
      {list.map((b, i) => {
        const prev = list[i - 1], next = list[i + 1];
        const squareTop = !!(b.groupId && prev && prev.groupId === b.groupId && prev.end === b.start);
        const squareBottom = !!(b.groupId && next && next.groupId === b.groupId && next.start === b.end);
        const isEvent = b.type === "event", isCommute = b.type === "commute", isDropPick = b.type === "dropoff" || b.type === "pickup", isWfh = b.type === "wfh";
        let bg = p.color, border = "none";
        if (isEvent) { bg = ev.light; border = `1px solid ${ev.color}`; }
        else if (isWfh) { bg = p.light; }
        else if (isCommute) { bg = `repeating-linear-gradient(45deg, ${p.color}, ${p.color} 3px, ${p.dim} 3px, ${p.dim} 6px)`; }
        else if (isDropPick) { bg = p.color; border = "1.5px solid #fff"; }
        const baseR = isDropPick ? 4 : 3;
        const rTop = squareTop ? 0 : baseR, rBottom = squareBottom ? 0 : baseR;
        return (
          <div key={i} style={{ position: "absolute", top: `${pct(b.start)}%`, height: `${Math.max(pct(b.end) - pct(b.start), 1)}%`, left: 1, right: 1, borderRadius: `${rTop}px ${rTop}px ${rBottom}px ${rBottom}px`, background: bg, border, zIndex: isEvent ? 3 : isDropPick ? 2 : 1 }} />
        );
      })}
    </div>
  );
}
function personDayInfo(blocks, pid, meta, eventTextColor) {
  const events = blocks.filter((b) => b.person === pid && b.type === "event");
  if (events.length > 0) { const label = events[0].label ? events[0].label.slice(0, 2) : "イベ"; return { text: label, color: eventTextColor }; }
  if (blocks.some((b) => b.person === pid && b.type === "office")) return { text: "出社", color: meta[pid].color };
  if (blocks.some((b) => b.person === pid && b.type === "wfh")) return { text: "在宅", color: meta[pid].color };
  return { text: "", color: "#a7a39c" };
}

/* ============================================================
   Week View
   ============================================================ */
function WeekView({ current, dataByDate, onSelectDay, onWeekShift }) {
  const monday = startOfWeekMon(current);
  const days = Array.from({ length: 6 }, (_, i) => addDays(monday, i));
  return (
    <div style={styles.weekView}>
      <div style={styles.monthNav}>
        <button style={styles.chevBtn} onClick={() => onWeekShift(-1)}>‹</button>
        <span style={{ fontSize: 12, color: "#8a877f" }}>タップで日表示へ</span>
        <button style={styles.chevBtn} onClick={() => onWeekShift(1)}>›</button>
      </div>
      <div style={styles.weekGrid}>
        {days.map((d) => <MiniDayCell key={dateKey(d)} date={d} blocks={dataByDate[dateKey(d)] || []} onClick={() => onSelectDay(d)} />)}
      </div>
    </div>
  );
}
function MiniDayCell({ date, blocks, onClick }) {
  const yuri = usePerson("yuri"), yuya = usePerson("yuya");
  const meta = { yuri, yuya };
  const isToday = dateKey(date) === dateKey(new Date());
  const drop = blocks.find((b) => b.type === "dropoff"), pick = blocks.find((b) => b.type === "pickup");
  return (
    <button style={{ ...styles.weekCell, ...(isToday ? styles.weekCellToday : {}) }} onClick={onClick}>
      <div style={styles.weekCellHeader}>
        <span style={{ fontWeight: 900, fontSize: 18 }}>{date.getDate()}</span>
        <span style={{ fontSize: 12, color: "#8a877f" }}>（{weekdayJP[date.getDay()]}）</span>
      </div>
      <div style={styles.weekCellDropRow}>{drop ? `送り：${meta[drop.person].name}` : "\u00A0"}</div>
      <div style={styles.weekCellTracks}>
        <MiniPersonTrack blocks={blocks} pid="yuri" meta={meta} />
        <MiniPersonTrack blocks={blocks} pid="yuya" meta={meta} />
      </div>
      <div style={styles.weekCellPickRow}>{pick ? `迎え：${meta[pick.person].name}` : "\u00A0"}</div>
    </button>
  );
}

/* ============================================================
   Month View
   ============================================================ */
function MonthView({ current, dataByDate, onSelectDay, onMonthShift }) {
  const yuri = usePerson("yuri"), yuya = usePerson("yuya");
  const meta = { yuri, yuya };
  const ev = useEventColor();
  const year = current.getFullYear(), month = current.getMonth();
  const firstOfMonth = new Date(year, month, 1);
  const startOffset = firstOfMonth.getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells = [];
  for (let i = 0; i < startOffset; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(new Date(year, month, d));
  while (cells.length % 7 !== 0) cells.push(null);
  const numRows = cells.length / 7;

  return (
    <div style={styles.monthView}>
      <div style={styles.monthNav}>
        <button style={styles.chevBtn} onClick={() => onMonthShift(-1)}>‹</button>
        <span style={{ fontSize: 12, color: "#8a877f" }}>タップで日表示へ</span>
        <button style={styles.chevBtn} onClick={() => onMonthShift(1)}>›</button>
      </div>
      <div style={styles.monthWeekdays}>{weekdayJP.map((w) => <div key={w} style={styles.monthWeekdayCell}>{w}</div>)}</div>
      <div style={{ ...styles.monthGrid, gridTemplateRows: `repeat(${numRows}, 1fr)` }}>
        {cells.map((d, i) => {
          if (!d) return <div key={i} style={styles.monthCellEmpty} />;
          const blocks = dataByDate[dateKey(d)] || [];
          const drop = blocks.find((b) => b.type === "dropoff"), pick = blocks.find((b) => b.type === "pickup");
          const yuriInfo = personDayInfo(blocks, "yuri", meta, ev.text), yuyaInfo = personDayInfo(blocks, "yuya", meta, ev.text);
          const isToday = dateKey(d) === dateKey(new Date());
          return (
            <button key={i} style={{ ...styles.monthCell, ...(isToday ? styles.monthCellToday : {}) }} onClick={() => onSelectDay(d)}>
              <div style={styles.monthCellDate}>{d.getDate()}</div>
              <div style={styles.monthCellDropRow}>{drop ? `送:${meta[drop.person].name}` : "\u00A0"}</div>
              <div style={styles.monthCellTracks}>
                <MiniPersonTrack blocks={blocks} pid="yuri" meta={meta} />
                <MiniPersonTrack blocks={blocks} pid="yuya" meta={meta} />
              </div>
              <div style={styles.monthCellStatusRow}>
                <span style={{ flex: 1, color: yuriInfo.color, textAlign: "center" }}>{yuriInfo.text}</span>
                <span style={{ flex: 1, color: yuyaInfo.color, textAlign: "center" }}>{yuyaInfo.text}</span>
              </div>
              <div style={styles.monthCellPickRow}>{pick ? `迎:${meta[pick.person].name}` : "\u00A0"}</div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ============================================================
   Editor (add / edit block)
   ============================================================ */
function Editor({ editor, settings, shared, dayBlocks, onClose, onSave, onDelete }) {
  const yuri = usePerson("yuri"), yuya = usePerson("yuya");
  const meta = { yuri, yuya };
  const editing = editor.mode === "edit";
  const initial = editing ? editor.block : null;

  const [person, setPerson] = useState(initial?.person || "yuri");
  const [type, setType] = useState(initial?.type === "commute" ? "office" : initial?.type || "office");
  const [start, setStart] = useState(initial ? toHM(initial.start) : "09:00");
  const [end, setEnd] = useState(initial ? toHM(initial.end) : "17:00");
  const [label, setLabel] = useState(initial?.label || "");

  const s = settings[person];
  const isDropPick = type === "dropoff" || type === "pickup";

  useEffect(() => {
    if (editing) return;
    if (type === "office") { setStart(s.officeStart); setEnd(s.officeEnd); }
    else if (type === "wfh") { setStart(s.homeStart); setEnd(s.homeEnd); }
    else if (type === "dropoff") { setStart(s.dropoff); }
    else if (type === "pickup") { setStart(s.pickup); }
    // eslint-disable-next-line
  }, [type, person]);

  const submit = () => {
    const st = toMin(start);
    let en = toMin(end);
    if (type === "dropoff") en = st + shared.dropoffDuration;
    if (type === "pickup") en = st + shared.pickupDuration;
    if (en <= st) { alert("終了時刻は開始時刻より後にしてください"); return; }
    const removeGroupOf = editing ? initial : undefined;
    if (type === "office") {
      const s2 = { ...settings[person], officeStart: start, officeEnd: end };
      onSave({ removeGroupOf, newBlocks: genOfficeBlocks(person, s2, uid()) });
      return;
    }
    const keepId = editing && initial.type === type ? initial.id : undefined;
    const extra = type === "event" ? { label } : {};
    onSave({ removeGroupOf, newBlocks: [{ id: keepId, person, type, start: st, end: en, ...extra }] });
  };

  return (
    <div style={styles.editorOverlay} onClick={onClose}>
      <div style={styles.editorSheet} onClick={(e) => e.stopPropagation()}>
        <div style={styles.editorHandle} />
        <div style={styles.editorTitle}>{editing ? "予定を編集" : "予定を追加"}</div>

        <label style={styles.fieldLabel}>対象</label>
        <div style={styles.segRow}>
          {["yuri", "yuya"].map((pid) => (
            <button key={pid} style={{ ...styles.segBtn, ...(person === pid ? { background: meta[pid].color, color: "#fff", borderColor: meta[pid].color } : {}) }} onClick={() => setPerson(pid)}>
              <PersonIcon id={pid} color={person === pid ? "#fff" : meta[pid].color} /> {meta[pid].name}
            </button>
          ))}
        </div>

        <label style={styles.fieldLabel}>種類</label>
        <div style={styles.segRowWrap}>
          {["office", "wfh", "event", "dropoff", "pickup"].map((t) => (
            <button key={t} style={{ ...styles.segBtnSmall, ...(type === t ? { background: INK, color: "#fff", borderColor: INK } : {}) }} onClick={() => setType(t)}>{TYPE_META[t].label}</button>
          ))}
        </div>

        {type === "event" && (
          <>
            <label style={styles.fieldLabel}>イベント名</label>
            <input style={styles.input} value={label} onChange={(e) => setLabel(e.target.value)} placeholder="例）健診" />
          </>
        )}

        {isDropPick ? (
          <>
            <label style={styles.fieldLabel}>時間</label>
            <DrumTimePicker value={start} onChange={setStart} />
            <div style={{ fontSize: 11, color: "#8a877f", marginTop: 6 }}>所要時間は設定画面の値（{type === "dropoff" ? shared.dropoffDuration : shared.pickupDuration}分）が自動で適用されます</div>
          </>
        ) : (
          <>
            <div style={styles.timeRow}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <label style={styles.fieldLabel}>開始</label>
                <DrumTimePicker value={start} onChange={setStart} />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <label style={styles.fieldLabel}>終了</label>
                <DrumTimePicker value={end} onChange={setEnd} />
              </div>
            </div>
            {type === "office" && <div style={{ fontSize: 11, color: "#8a877f", marginTop: 8, marginBottom: 8 }}>通勤時間は設定画面の値から自動生成されます（既存の通勤も置き換わります）</div>}
          </>
        )}

        <div style={styles.editorActions}>
          {editing && <button style={styles.deleteBtn} onClick={() => onDelete(initial)}>削除</button>}
          <button style={styles.cancelBtn} onClick={onClose}>キャンセル</button>
          <button style={styles.saveBtn} onClick={submit}>保存</button>
        </div>
      </div>
    </div>
  );
}

/* ============================================================
   Banner popup for 送り／迎え
   ============================================================ */
function BannerEditor({ type, initialBlock, settings, shared, onClose, onSave, onDelete }) {
  const yuri = usePerson("yuri"), yuya = usePerson("yuya");
  const meta = { yuri, yuya };
  const title = type === "dropoff" ? "送りを設定" : "迎えを設定";
  const duration = type === "dropoff" ? shared.dropoffDuration : shared.pickupDuration;

  const [person, setPerson] = useState(initialBlock?.person || "yuri");
  const [time, setTime] = useState(initialBlock ? toHM(initialBlock.start) : settings[initialBlock?.person || "yuri"][type]);

  useEffect(() => {
    if (initialBlock) return;
    setTime(settings[person][type]);
    // eslint-disable-next-line
  }, [person]);

  const submit = () => {
    const st = toMin(time);
    onSave({ removeGroupOf: undefined, newBlocks: [{ id: initialBlock?.id, person, type, start: st, end: st + duration }] });
  };

  return (
    <div style={styles.editorOverlay} onClick={onClose}>
      <div style={styles.editorSheet} onClick={(e) => e.stopPropagation()}>
        <div style={styles.editorHandle} />
        <div style={styles.editorTitle}>{title}</div>
        <label style={styles.fieldLabel}>担当</label>
        <div style={styles.segRow}>
          {["yuri", "yuya"].map((pid) => (
            <button key={pid} style={{ ...styles.segBtn, ...(person === pid ? { background: meta[pid].color, color: "#fff", borderColor: meta[pid].color } : {}) }} onClick={() => setPerson(pid)}>
              <PersonIcon id={pid} color={person === pid ? "#fff" : meta[pid].color} /> {meta[pid].name}
            </button>
          ))}
        </div>
        <label style={styles.fieldLabel}>時間</label>
        <DrumTimePicker value={time} onChange={setTime} />
        <div style={{ fontSize: 11, color: "#8a877f", marginTop: 6 }}>所要時間：{duration}分（設定画面で変更できます）</div>
        <div style={styles.editorActions}>
          {initialBlock && <button style={styles.deleteBtn} onClick={() => onDelete(initialBlock)}>削除</button>}
          <button style={styles.cancelBtn} onClick={onClose}>キャンセル</button>
          <button style={styles.saveBtn} onClick={submit}>決定</button>
        </div>
      </div>
    </div>
  );
}

/* ============================================================
   Settings
   ============================================================ */
function SettingsView({ settings, setSettings, shared, setShared, personMeta, setPersonMeta }) {
  const [metaPopup, setMetaPopup] = useState(null);
  const update = (pid, field, value) => setSettings((prev) => ({ ...prev, [pid]: { ...prev[pid], [field]: value } }));
  const updateShared = (field, value) => setShared((prev) => ({ ...prev, [field]: value }));

  return (
    <div style={styles.settingsView}>
      <div style={styles.settingsCard}>
        <div style={{ ...styles.settingsCardHeader, background: "#EFEEEA", color: INK }}><span>送迎の所要時間</span></div>
        <SettingsField label="送りの所要時間（分）" value={shared.dropoffDuration} onChange={(v) => updateShared("dropoffDuration", Number(v))} type="number" />
        <SettingsField label="迎えの所要時間（分）" value={shared.pickupDuration} onChange={(v) => updateShared("pickupDuration", Number(v))} type="number" />
      </div>

      {["yuri", "yuya"].map((pid) => (
        <div key={pid} style={styles.settingsCard}>
          <button style={{ ...styles.settingsCardHeader, background: rgba(personMeta[pid].color, 0.14), color: personMeta[pid].color }} onClick={() => setMetaPopup(pid)}>
            <span style={{ display: "flex", alignItems: "center" }}><PersonIcon id={pid} color={personMeta[pid].color} /> {personMeta[pid].name} の初期時間</span>
            <span style={{ fontSize: 11, fontWeight: 700, opacity: 0.75 }}>名前・色を変更 ›</span>
          </button>

          <div style={styles.settingsGroupLabel}>出社</div>
          <SettingsField label="勤務開始" value={settings[pid].officeStart} onChange={(v) => update(pid, "officeStart", v)} type="time" />
          <SettingsField label="勤務終了" value={settings[pid].officeEnd} onChange={(v) => update(pid, "officeEnd", v)} type="time" />
          <SettingsField label="通勤時間（出勤前・分）" value={settings[pid].commuteBefore} onChange={(v) => update(pid, "commuteBefore", Number(v))} type="number" />
          <SettingsField label="通勤時間（退勤後・分）" value={settings[pid].commuteAfter} onChange={(v) => update(pid, "commuteAfter", Number(v))} type="number" />

          <div style={styles.settingsGroupLabel}>在宅</div>
          <SettingsField label="勤務開始" value={settings[pid].homeStart} onChange={(v) => update(pid, "homeStart", v)} type="time" />
          <SettingsField label="勤務終了" value={settings[pid].homeEnd} onChange={(v) => update(pid, "homeEnd", v)} type="time" />

          <div style={styles.settingsGroupLabel}>送迎の基準時間</div>
          <SettingsField label="送り時間" value={settings[pid].dropoff} onChange={(v) => update(pid, "dropoff", v)} type="time" />
          <SettingsField label="迎え時間" value={settings[pid].pickup} onChange={(v) => update(pid, "pickup", v)} type="time" />
        </div>
      ))}

      {metaPopup && (
        <PersonMetaEditor personId={metaPopup} personMeta={personMeta} onClose={() => setMetaPopup(null)} onSave={(pid, patch) => { setPersonMeta((prev) => ({ ...prev, [pid]: { ...prev[pid], ...patch } })); setMetaPopup(null); }} />
      )}
    </div>
  );
}
function PersonMetaEditor({ personId, personMeta, onClose, onSave }) {
  const [name, setName] = useState(personMeta[personId].name);
  const [color, setColor] = useState(personMeta[personId].color);
  return (
    <div style={styles.editorOverlay} onClick={onClose}>
      <div style={styles.editorSheet} onClick={(e) => e.stopPropagation()}>
        <div style={styles.editorHandle} />
        <div style={styles.editorTitle}><PersonIcon id={personId} color={color} size={18} /> 名前・テーマカラー</div>
        <label style={styles.fieldLabel}>名前</label>
        <input style={styles.input} value={name} onChange={(e) => setName(e.target.value)} placeholder="名前" />
        <label style={styles.fieldLabel}>テーマカラー</label>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <input type="color" style={styles.colorInput} value={color} onChange={(e) => setColor(e.target.value)} />
          <span style={{ fontSize: 12, fontFamily: "'JetBrains Mono', monospace", color: "#8a877f" }}>{color}</span>
        </div>
        <div style={styles.editorActions}>
          <button style={styles.cancelBtn} onClick={onClose}>キャンセル</button>
          <button style={styles.saveBtn} onClick={() => onSave(personId, { name: name.trim() || personMeta[personId].name, color })}>決定</button>
        </div>
      </div>
    </div>
  );
}
function SettingsField({ label, value, onChange, type }) {
  return (
    <div style={styles.settingsRow}>
      <span style={styles.settingsRowLabel}>{label}</span>
      <input type={type} style={styles.settingsInput} value={value} onChange={(e) => onChange(e.target.value)} min={type === "number" ? 0 : undefined} {...(type === "time" ? TIME_PROPS : {})} />
    </div>
  );
}

function BarsIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
      <rect y="3" width="20" height="2" rx="1" fill={INK} />
      <rect y="9" width="20" height="2" rx="1" fill={INK} />
      <rect y="15" width="20" height="2" rx="1" fill={INK} />
    </svg>
  );
}

/* ============================================================
   Styles
   ============================================================ */
const styles = {
  appShell: { fontFamily: "'Zen Kaku Gothic New', 'Hiragino Sans', sans-serif", background: BOARD_BG, color: INK, width: "100%", maxWidth: 480, margin: "0 auto", display: "flex", flexDirection: "column", position: "relative", boxShadow: "0 0 40px rgba(0,0,0,0.06)", overflow: "hidden" },
  header: { display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 14px", background: "#FFFFFF", borderBottom: `1px solid ${LINE}`, zIndex: 20, flex: "0 0 auto" },
  iconBtn: { background: "none", border: "none", padding: 6, display: "flex" },
  headerCenter: { display: "flex", alignItems: "center", gap: 4, minWidth: 0 },
  headerDate: { fontWeight: 700, fontSize: 14, letterSpacing: 0.2, whiteSpace: "nowrap" },
  todayBadge: { fontSize: 10, fontWeight: 900, background: INK, color: "#fff", padding: "2px 7px", borderRadius: 10, marginRight: 2 },
  chevBtn: { background: "none", border: "none", fontSize: 20, color: "#8a877f", width: 24, height: 24, lineHeight: "24px" },
  headerRight: { display: "flex", gap: 5 },
  pillBtn: { border: `1px solid ${LINE}`, background: "#fff", borderRadius: 20, fontSize: 11, padding: "5px 10px", color: "#8a877f", fontWeight: 700 },
  pillBtnActive: { background: INK, color: "#fff", borderColor: INK },
  pillBtnDisabled: { opacity: 0.35, pointerEvents: "none" },

  drawerOverlay: { position: "fixed", inset: 0, background: "rgba(20,20,20,0.35)", zIndex: 40, display: "flex" },
  drawer: { width: 200, background: "#fff", height: "100%", padding: "24px 14px" },
  drawerItem: { display: "flex", alignItems: "center", width: "100%", padding: "12px 8px", background: "none", border: "none", borderRadius: 8, fontSize: 14, textAlign: "left", fontWeight: 600 },

  body: { flex: "1 1 auto", display: "flex", flexDirection: "column", minHeight: 0, touchAction: "pan-y", width: "100%" },

  dayView: { flex: 1, display: "flex", flexDirection: "column", overflow: "hidden", minHeight: 0, width: "100%" },
  pickupBanner: { flex: "0 0 auto", margin: "10px 14px 0", background: "#fff", border: `1px solid ${LINE}`, borderRadius: 12, padding: "6px 4px", display: "flex", alignItems: "center" },
  pickupCol: { flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 2, background: "none", border: "none", padding: "6px 4px", borderRadius: 8, minWidth: 0 },
  bannerDivider: { width: 1, alignSelf: "stretch", background: LINE, margin: "2px 0" },
  pickupLabel: { fontSize: 10.5, color: "#8a877f", fontWeight: 700 },
  pickupValue: { fontSize: 15, fontWeight: 900, display: "flex", alignItems: "center" },
  pickupTime: { fontSize: 11, fontWeight: 700, color: "#a7a39c", marginLeft: 6, fontFamily: "'JetBrains Mono', monospace" },

  quickRow: { flex: "0 0 auto", display: "flex", gap: 10, margin: "8px 14px 0" },
  quickBtn: { flex: 1, minWidth: 0, border: "none", borderRadius: 10, padding: "12px 6px", fontWeight: 700, fontSize: 13, display: "flex", alignItems: "center", justifyContent: "center", whiteSpace: "nowrap", overflow: "hidden" },

  timelineWrap: { flex: "1 1 auto", margin: "10px 14px 8px", minHeight: 0, display: "flex", flexDirection: "column", position: "relative" },
  timelineHeaderRow: { flex: "0 0 auto", position: "relative", height: 22, marginBottom: 4 },
  timelineTrackArea: { flex: "1 1 auto", position: "relative", minHeight: 0 },
  hourLine: { borderTop: `1px solid ${LINE}` },
  hourLabelCenter: { position: "absolute", left: "50%", top: 0, transform: "translate(-50%, -50%)", background: BOARD_BG, padding: "0 5px", fontSize: 9.5, color: "#8a877f", fontWeight: 700, fontFamily: "'JetBrains Mono', monospace", zIndex: 2, whiteSpace: "nowrap" },
  colHeaderChip: { fontSize: 10.5, color: "#fff", padding: "2px 8px 2px 4px", borderRadius: 20, fontWeight: 700, display: "flex", alignItems: "center", whiteSpace: "nowrap" },

  bottomRow: { flex: "0 0 auto", display: "flex", alignItems: "center", justifyContent: "space-between", margin: "8px 14px 0", padding: "0 0 calc(10px + env(safe-area-inset-bottom))", gap: 8 },
  addFab: { flexShrink: 0, background: INK, color: "#fff", border: "none", borderRadius: 30, padding: "11px 22px", fontWeight: 700, fontSize: 13, boxShadow: "0 6px 18px rgba(0,0,0,0.2)", whiteSpace: "nowrap" },
  resetLink: { background: "none", border: "none", color: "#a7a39c", fontSize: 11.5, fontWeight: 700, padding: "8px 4px", whiteSpace: "nowrap" },
  resetConfirmRow: { display: "flex", gap: 6 },
  resetConfirmYes: { background: "#B23B2E", color: "#fff", border: "none", borderRadius: 8, padding: "8px 10px", fontWeight: 700, fontSize: 11.5, whiteSpace: "nowrap" },
  resetConfirmNo: { background: "#fff", color: "#8a877f", border: `1px solid ${LINE}`, borderRadius: 8, padding: "8px 10px", fontWeight: 700, fontSize: 11.5, whiteSpace: "nowrap" },

  weekView: { flex: 1, display: "flex", flexDirection: "column", padding: 14, overflow: "hidden", minHeight: 0 },
  weekGrid: { flex: 1, display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gridTemplateRows: "1fr 1fr", gap: 10, minHeight: 0 },
  weekCell: { background: "#fff", border: `1px solid ${LINE}`, borderRadius: 12, padding: 8, textAlign: "left", display: "flex", flexDirection: "column", gap: 4, height: "100%", minHeight: 0, minWidth: 0 },
  weekCellToday: { borderColor: INK, borderWidth: 2 },
  weekCellHeader: { display: "flex", alignItems: "baseline", gap: 3, flex: "0 0 auto" },
  weekCellDropRow: { flex: "0 0 auto", fontSize: 9.5, fontWeight: 700, color: "#8a877f", lineHeight: "12px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  weekCellPickRow: { flex: "0 0 auto", fontSize: 9.5, fontWeight: 700, color: "#8a877f", lineHeight: "12px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  weekCellTracks: { flex: 1, display: "flex", gap: 6, position: "relative", minHeight: 0 },

  miniTrack: { flex: 1, position: "relative", background: FREE_COLOR, borderRadius: 5, minWidth: 0 },

  monthView: { flex: 1, display: "flex", flexDirection: "column", padding: "10px 14px 14px", overflow: "hidden", minHeight: 0 },
  monthNav: { flex: "0 0 auto", display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 },
  monthWeekdays: { flex: "0 0 auto", display: "grid", gridTemplateColumns: "repeat(7,1fr)", marginBottom: 4 },
  monthWeekdayCell: { textAlign: "center", fontSize: 11, color: "#a7a39c", fontWeight: 700 },
  monthGrid: { flex: 1, display: "grid", gridTemplateColumns: "repeat(7,1fr)", gap: 5, minHeight: 0 },
  monthCellEmpty: {},
  monthCell: { background: "#fff", border: `1px solid ${LINE}`, borderRadius: 9, height: "100%", minHeight: 0, minWidth: 0, padding: 4, display: "flex", flexDirection: "column", fontSize: 8.5 },
  monthCellToday: { borderColor: INK, borderWidth: 2 },
  monthCellDate: { fontSize: 11, fontWeight: 700, marginBottom: 2, textAlign: "left" },
  monthCellDropRow: { flex: "0 0 auto", fontWeight: 700, color: "#8a877f", lineHeight: "11px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  monthCellPickRow: { flex: "0 0 auto", fontWeight: 700, color: "#8a877f", lineHeight: "11px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  monthCellTracks: { flex: 1, display: "flex", gap: 3, position: "relative", minHeight: 8, margin: "2px 0" },
  monthCellStatusRow: { flex: "0 0 auto", display: "flex", fontWeight: 700, lineHeight: "11px" },

  editorOverlay: { position: "fixed", inset: 0, background: "rgba(20,20,20,0.4)", zIndex: 50, display: "flex", alignItems: "flex-end" },
  editorSheet: { width: "100%", maxWidth: 480, margin: "0 auto", background: "#fff", borderRadius: "18px 18px 0 0", padding: "10px 18px 22px", maxHeight: "88vh", overflowY: "auto", overflowX: "hidden", boxSizing: "border-box" },
  editorHandle: { width: 40, height: 4, background: LINE, borderRadius: 4, margin: "4px auto 12px" },
  editorTitle: { fontSize: 16, fontWeight: 900, marginBottom: 14, display: "flex", alignItems: "center" },
  fieldLabel: { fontSize: 11, color: "#8a877f", fontWeight: 700, display: "block", marginBottom: 6, marginTop: 12 },
  warnNote: { fontSize: 11, color: "#B23B2E", background: "#FCE4E0", borderRadius: 8, padding: "6px 10px", marginTop: 8 },
  segRow: { display: "flex", gap: 8 },
  segRowWrap: { display: "flex", gap: 8, flexWrap: "wrap" },
  segBtn: { flex: 1, minWidth: 0, border: `1px solid ${LINE}`, background: "#fff", borderRadius: 10, padding: "10px 4px", fontWeight: 700, fontSize: 13, display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden", whiteSpace: "nowrap" },
  segBtnSmall: { border: `1px solid ${LINE}`, background: "#fff", borderRadius: 20, padding: "7px 14px", fontSize: 12, fontWeight: 700 },
  input: { width: "100%", border: `1px solid ${LINE}`, borderRadius: 8, padding: "9px 10px", fontSize: 16, boxSizing: "border-box" },
  timeRow: { display: "flex", gap: 10, minWidth: 0 },
  editorActions: { display: "flex", gap: 8, marginTop: 20 },
  deleteBtn: { border: "none", background: "#FCE4E0", color: "#B23B2E", borderRadius: 10, padding: "12px 14px", fontWeight: 700, fontSize: 13, flexShrink: 0 },
  cancelBtn: { flex: 1, border: `1px solid ${LINE}`, background: "#fff", borderRadius: 10, padding: "12px 0", fontWeight: 700, fontSize: 13 },
  saveBtn: { flex: 1, border: "none", background: INK, color: "#fff", borderRadius: 10, padding: "12px 0", fontWeight: 700, fontSize: 13 },

  wheelWrap: { position: "relative", display: "flex", justifyContent: "center", alignItems: "center", gap: 2, border: `1px solid ${LINE}`, borderRadius: 10, background: "#FAFAF8", padding: "0 6px", maxWidth: "100%" },
  wheelHighlight: { position: "absolute", top: WHEEL_ITEM_H, left: 6, right: 6, height: WHEEL_ITEM_H, background: "rgba(27,29,34,0.05)", border: `1px solid ${LINE}`, borderRadius: 8, pointerEvents: "none" },
  wheelCol: { height: WHEEL_ITEM_H * 3, width: 50, overflowY: "auto", scrollSnapType: "y mandatory", WebkitOverflowScrolling: "touch" },
  wheelItem: { height: WHEEL_ITEM_H, display: "flex", alignItems: "center", justifyContent: "center", scrollSnapAlign: "center", fontFamily: "'JetBrains Mono', monospace" },
  wheelColon: { fontWeight: 900, fontSize: 16, color: INK },

  settingsView: { padding: 14, display: "flex", flexDirection: "column", gap: 14 },
  settingsCard: { background: "#fff", border: `1px solid ${LINE}`, borderRadius: 12, overflow: "visible" },
  settingsCardHeader: { width: "100%", border: "none", padding: "12px 14px", fontWeight: 900, fontSize: 14, display: "flex", alignItems: "center", justifyContent: "space-between", textAlign: "left", borderRadius: "12px 12px 0 0" },
  settingsGroupLabel: { fontSize: 11, fontWeight: 700, color: "#a7a39c", padding: "10px 14px 0" },
  settingsRow: { display: "flex", alignItems: "center", justifyContent: "space-between", padding: "8px 14px", gap: 10, flexWrap: "wrap" },
  settingsRowLabel: { fontSize: 13 },
  settingsInput: { border: `1px solid ${LINE}`, borderRadius: 8, padding: "6px 8px", fontSize: 16, minWidth: 100, fontFamily: "'JetBrains Mono', monospace", textAlign: "right", flex: "0 0 auto" },
  colorInput: { width: 40, height: 32, border: `1px solid ${LINE}`, borderRadius: 6, padding: 2, background: "#fff" },
};
