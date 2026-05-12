"use client";
import { useState, useCallback, useRef, useEffect } from "react";
import dynamic from "next/dynamic";

const Map = dynamic(() => import("./gis/MapComponent"), { ssr: false });

// ─── Types ────────────────────────────────────────────────────────────────────
type LatLng   = [number, number];
type TileMode = "osm" | "satellite";

interface Suggestion {
  display_name: string;
  lat: string;
  lon: string;
}

// ─── GPS Parser ───────────────────────────────────────────────────────────────
// col 16 = lon (E7), col 17 = lat (E7) — row 0 is header, skip it
const parseGPS = (text: string): LatLng[] => {
  const results: LatLng[] = [];

  text.split("\n").forEach((line, i) => {
    if (i === 0) return;
    const parts = line.trim().split(",");
    if (parts.length < 18) return;

    let lon = Number(parts[16]) / 1e7;
    let lat = Number(parts[17]) / 1e7;
    if (isNaN(lat) || isNaN(lon)) return;
    if (Math.abs(lat) > 90) [lat, lon] = [lon, lat];
    if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return;

    results.push([lat, lon]);
  });

  return results;
};

// ─── Component ────────────────────────────────────────────────────────────────
export default function Page() {

  // map state
  const [gpsPath,    setGpsPath]    = useState<LatLng[]>([]);
  const [coordPoint, setCoordPoint] = useState<LatLng | null>(null);
  const [placePoint, setPlacePoint] = useState<LatLng | null>(null);
  const [tileMode,   setTileMode]   = useState<TileMode>("osm");

  // search state
  const [searchValue,  setSearchValue]  = useState("");
  const [suggestions,  setSuggestions]  = useState<Suggestion[]>([]);
  const [showDropdown, setShowDropdown] = useState(false);
  const [loading,      setLoading]      = useState(false);
  const [statusMsg,    setStatusMsg]    = useState("");

  // file state
  const [fileName,   setFileName]   = useState("");
  const [pointCount, setPointCount] = useState(0);

  // refs
  const fileRef       = useRef<HTMLInputElement>(null);
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mapRef        = useRef<any>(null);

  const hasData = gpsPath.length > 0 || !!coordPoint || !!placePoint;

  // ─── Autocomplete ────────────────────────────────────────────────────────
  const fetchSuggestions = useCallback(async (query: string) => {
    if (query.length < 2) { setSuggestions([]); return; }
    try {
      const res  = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}&countrycodes=eg&accept-language=ar&limit=5`
      );
      const data: Suggestion[] = await res.json();
      setSuggestions(data);
      setShowDropdown(data.length > 0);
    } catch {
      setSuggestions([]);
    }
  }, []);

  const onSearchInput = (value: string) => {
    setSearchValue(value);
    if (debounceTimer.current) clearTimeout(debounceTimer.current);
    debounceTimer.current = setTimeout(() => fetchSuggestions(value), 300);
  };

  const pickSuggestion = (s: Suggestion) => {
    setPlacePoint([parseFloat(s.lat), parseFloat(s.lon)]);
    setSearchValue(s.display_name.split("،")[0]);
    setStatusMsg(s.display_name.split("،")[0]);
    setShowDropdown(false);
  };

  // ─── Main search (Enter or button) ───────────────────────────────────────
  const handleSearch = useCallback(async () => {
    const val = searchValue.trim();
    if (!val) return;
    setShowDropdown(false);

    // try coordinates first
    const parts = val.split(/[,\s]+/);
    if (parts.length >= 2) {
      let lat = parseFloat(parts[0]);
      let lng = parseFloat(parts[1]);
      if (!isNaN(lat) && !isNaN(lng)) {
        if (Math.abs(lat) > 90) [lat, lng] = [lng, lat];
        setCoordPoint([lat, lng]);
        setStatusMsg(`${lat.toFixed(5)}, ${lng.toFixed(5)}`);
        return;
      }
    }

    // geocode via Nominatim
    setLoading(true);
    setStatusMsg("جارٍ البحث...");
    try {
      const res  = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(val)}&countrycodes=eg&accept-language=ar`
      );
      const data = await res.json();
      if (data.length > 0) {
        setPlacePoint([parseFloat(data[0].lat), parseFloat(data[0].lon)]);
        setStatusMsg(data[0].display_name.split("،")[0]);
      } else {
        setStatusMsg("لم يتم العثور على الموقع");
      }
    } catch {
      setStatusMsg("خطأ في الاتصال");
    } finally {
      setLoading(false);
    }
  }, [searchValue]);

  // ─── File upload ─────────────────────────────────────────────────────────
  const handleFileUpload = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setLoading(true);
    setStatusMsg("جارٍ تحليل الملف...");
    try {
      const path = parseGPS(await file.text());
      setGpsPath(path);
      setFileName(file.name);
      setPointCount(path.length);
      setStatusMsg(
        path.length > 0
          ? `${path.length.toLocaleString("ar-EG")} نقطة GPS`
          : "لم يتم العثور على بيانات صالحة"
      );
    } catch {
      setStatusMsg("خطأ في قراءة الملف");
    } finally {
      setLoading(false);
    }
  }, []);

  // ─── Zoom (calls leaflet map instance directly) ───────────────────────────
  const zoomIn  = () => mapRef.current?.zoomIn();
  const zoomOut = () => mapRef.current?.zoomOut();

  // ─── Clear all ───────────────────────────────────────────────────────────
  const clearAll = useCallback(() => {
    setGpsPath([]); setCoordPoint(null); setPlacePoint(null);
    setFileName(""); setPointCount(0); setStatusMsg("");
    setSearchValue(""); setSuggestions([]); setShowDropdown(false);
  }, []);

  // close dropdown on outside click
  useEffect(() => {
    const close = () => setShowDropdown(false);
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, []);

  // ─── Render ──────────────────────────────────────────────────────────────
  return (
    <div style={S.root}>

      {/* MAP */}
      <div style={S.mapLayer}>
        <Map
          gpsPath={gpsPath}
          coordPoint={coordPoint}
          placePoint={placePoint}
          tileMode={tileMode}
          onMapReady={(map: any) => { mapRef.current = map; }}
        />
      </div>

      {/* ── TOP UI ── */}
      <div style={S.topUI}>

        {/* Search pill */}
        <div style={S.searchPill}>
          <button onClick={hasData ? clearAll : undefined} style={S.iconBtn}>
            {hasData ? <BackIcon /> : <MenuIcon />}
          </button>

          {/* Input + autocomplete dropdown */}
          <div style={{ flex: 1, position: "relative" }} onClick={e => e.stopPropagation()}>
            <input
              value={searchValue}
              onChange={e => onSearchInput(e.target.value)}
              onKeyDown={e => e.key === "Enter" && handleSearch()}
              onFocus={() => suggestions.length > 0 && setShowDropdown(true)}
              placeholder="ابحث في الخرائط"
              style={S.searchInput}
            />

            {showDropdown && (
              <ul style={S.dropdown}>
                {suggestions.map((s, i) => (
                  <li
                    key={i}
                    onClick={() => pickSuggestion(s)}
                    style={S.dropdownItem}
                    onMouseEnter={e => (e.currentTarget.style.background = "#f1f3f4")}
                    onMouseLeave={e => (e.currentTarget.style.background = "#fff")}
                  >
                    <PinIcon />
                    <span style={{ flex: 1 }}>{s.display_name.split("،")[0]}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {searchValue && (
            <button
              onClick={() => { setSearchValue(""); setSuggestions([]); setShowDropdown(false); }}
              style={S.iconBtn}
            >
              <CloseIcon />
            </button>
          )}

          <div style={S.divider} />

          <button onClick={handleSearch} style={{ ...S.iconBtn, color: "#4285F4" }}>
            <SearchIcon />
          </button>
        </div>

        {/* Chips row */}
        <div style={S.chipsRow}>
          <button onClick={() => fileRef.current?.click()} style={chipStyle(!!fileName)}>
            <FileIcon />
            {fileName ? fileName.replace(/\.[^.]+$/, "") : "رفع ملف GPS"}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".txt,.csv,.log"
            onChange={handleFileUpload}
            style={{ display: "none" }}
          />

          <button
            onClick={() => setTileMode(m => m === "osm" ? "satellite" : "osm")}
            style={chipStyle(tileMode === "satellite")}
          >
            <SatIcon />
            {tileMode === "satellite" ? "صور فضائية" : "صورة الطرق"}
          </button>

          {(loading || statusMsg) && (
            <div style={S.statusChip}>
              {loading && <Spinner />}
              {statusMsg}
            </div>
          )}
        </div>

      </div>

      {/* ── ZOOM (top-left, below top UI) ── */}
      <div style={S.zoomControls}>
        <button onClick={zoomIn}  style={S.zoomBtn}>+</button>
        <div style={S.zoomDivider} />
        <button onClick={zoomOut} style={S.zoomBtn}>−</button>
      </div>

      {/* ── BOTTOM INFO CARD ── */}
      {hasData && (
        <div style={S.bottomCard}>
          <div style={S.bottomCardInner}>
            <div style={S.cardHandle} />
            <div style={S.cardTitle}>
              {gpsPath.length > 0
                ? `مسار GPS — ${pointCount.toLocaleString("ar-EG")} نقطة`
                : "موقع محدد"}
            </div>
          </div>
        </div>
      )}

      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700&display=swap');
        @keyframes spin { to { transform: rotate(360deg); } }
        input::placeholder { color: #9aa0a6; }
      `}</style>
    </div>
  );
}

// ─── Styles object ────────────────────────────────────────────────────────────
const S = {
  root:            { position: "absolute" as const, inset: 0, fontFamily: "'Cairo','Noto Kufi Arabic',sans-serif", direction: "rtl" as const },
  mapLayer:        { position: "absolute" as const, inset: 0 },
  topUI:           { position: "absolute" as const, top: 10, right: 10, left: 10, zIndex: 900, display: "flex", flexDirection: "column" as const, gap: 8 },
  searchPill:      { background: "#fff", borderRadius: 28, boxShadow: "0 2px 10px rgba(0,0,0,.22)", display: "flex", alignItems: "center", height: 50, padding: "0 14px", gap: 10, width: "300px" },
  searchInput:     { flex: 1, border: "none", outline: "none", fontSize: 15, color: "#3c4043", fontFamily: "inherit", background: "transparent", direction: "rtl" as const, width: "100%" },
  dropdown:        { position: "absolute" as const, top: "calc(100% + 6px)", right: 0, left: 0, background: "#fff", borderRadius: 12, boxShadow: "0 4px 16px rgba(0,0,0,.18)", listStyle: "none" as const, padding: "4px 0", margin: 0, zIndex: 1000, maxHeight: 240, overflowY: "auto" as const },
  dropdownItem:    { display: "flex", alignItems: "center", gap: 10, padding: "10px 14px", cursor: "pointer", fontSize: 13, color: "#3c4043", background: "#fff" },
  chipsRow:        { display: "flex", gap: 8, overflowX: "auto" as const, paddingBottom: 2 },
  statusChip:      { background: "#fff", borderRadius: 20, padding: "6px 14px", fontSize: 12, color: "#3c4043", boxShadow: "0 1px 4px rgba(0,0,0,.15)", whiteSpace: "nowrap" as const, display: "flex", alignItems: "center", gap: 6 },
  iconBtn:         { background: "none", border: "none", cursor: "pointer", padding: 4, borderRadius: 4, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 } as const,
  divider:         { width: 1, height: 24, background: "#e8eaed" },
  zoomControls:    { position: "absolute" as const, left: 10, top: 72, zIndex: 900, boxShadow: "0 1px 5px rgba(0,0,0,.2)", borderRadius: 4, overflow: "hidden" },
  zoomBtn:         { width: 40, height: 40, background: "#fff", border: "none", cursor: "pointer", fontSize: 22, fontWeight: 300 as const, color: "#5f6368", display: "flex", alignItems: "center", justifyContent: "center" },
  zoomDivider:     { height: 1, background: "#e8eaed" },
  bottomCard:      { position: "absolute" as const, bottom: 0, left: 0, zIndex: 900, width: 500 },
  bottomCardInner: { background: "#fff", borderRadius: "16px 16px 0 0" as const, padding: "12px 16px 32px", boxShadow: "0 -2px 10px rgba(0,0,0,.12)" },
  cardHandle:      { width: 36, height: 4, background: "#dadce0", borderRadius: 2, margin: "0 auto 14px" },
  cardTitle:       { fontSize: 17, fontWeight: 700 as const, color: "#202124", marginBottom: 3 },
};

// ─── Chip style (active/inactive) ────────────────────────────────────────────
const chipStyle = (active: boolean): React.CSSProperties => ({
  background:   active ? "#e8f0fe" : "#fff",
  borderRadius: 20,
  padding:      "7px 14px",
  fontSize:     13,
  color:        active ? "#1a73e8" : "#3c4043",
  boxShadow:    "0 1px 4px rgba(0,0,0,.15)",
  whiteSpace:   "nowrap",
  display:      "flex",
  alignItems:   "center",
  gap:          6,
  cursor:       "pointer",
  border:       "none",
  fontFamily:   "inherit",
  fontWeight:   active ? 600 : 400,
});

// ─── SVG Icon components ──────────────────────────────────────────────────────
const MenuIcon   = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#5f6368" strokeWidth="2.5"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>;
const BackIcon   = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#5f6368" strokeWidth="2.5"><path d="M19 12H5M12 5l-7 7 7 7"/></svg>;
const CloseIcon  = () => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#5f6368" strokeWidth="2.5"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>;
const SearchIcon = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>;
const FileIcon   = () => <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>;
const SatIcon    = () => <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/></svg>;
const PinIcon    = () => <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#9aa0a6" strokeWidth="2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>;
const Spinner    = () => <span style={{ display:"inline-block", width:11, height:11, border:"2px solid #4285F4", borderTopColor:"transparent", borderRadius:"50%", animation:"spin .7s linear infinite" }} />;
