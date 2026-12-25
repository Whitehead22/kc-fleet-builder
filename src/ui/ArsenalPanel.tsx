import { useMemo, useRef, useState } from 'react';
import type { ChangeEvent, DragEvent, KeyboardEvent } from 'react';
import { getShipById } from '../data/masterData';
import type { MasterDataCatalog } from '../data/masterData';
import { parseArsenalJson } from '../parsers/arsenalParser';
import type { PlayerArsenal } from '../types/domain';
import { createDemoArsenal } from './demoArsenal';

export type ArsenalPanelProps = {
  arsenal: PlayerArsenal | null;
  catalog: MasterDataCatalog | null;
  onArsenalLoaded: (arsenal: PlayerArsenal) => void;
  onClearArsenal: () => void;
};

function formatSourceLabel(format: PlayerArsenal['sourceFormat']): string {
  switch (format) {
    case 'kc3-profile':
      return 'KC3 Profile';
    case 'fleet-analysis':
      return 'FleetAnalysis';
    case 'deckbuilder':
      return 'DeckBuilder';
  }
}

export function ArsenalPanel({
  arsenal,
  catalog,
  onArsenalLoaded,
  onClearArsenal,
}: ArsenalPanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isPasteOpen, setIsPasteOpen] = useState(false);
  const [primaryJson, setPrimaryJson] = useState('');
  const [equipJson, setEquipJson] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [loadedFileName, setLoadedFileName] = useState<string | null>(null);

  const shipTypeCounts = useMemo(() => {
    if (!arsenal || !catalog) {
      return [];
    }
    const counts = new Map<string, number>();
    for (const ship of arsenal.ships) {
      const master = getShipById(catalog, ship.masterId);
      const typeLabel = master?.type ?? 'Unknown';
      counts.set(typeLabel, (counts.get(typeLabel) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 8);
  }, [arsenal, catalog]);

  const handleParsedText = (
    text: string,
    optionalEquipText?: string,
    fileName?: string,
  ) => {
    const result = parseArsenalJson(text, optionalEquipText);
    if (!result.ok) {
      setError(result.error);
      setWarnings([]);
      return;
    }
    setError(null);
    setWarnings(result.warnings);
    setLoadedFileName(fileName ?? null);
    onArsenalLoaded(result.arsenal);
  };

  const handleFile = async (file: File) => {
    try {
      const text = await file.text();
      handleParsedText(text, undefined, file.name);
    } catch (err) {
      const detail = err instanceof Error ? err.message : 'Unable to read file.';
      setError(`Failed to read "${file.name}": ${detail}`);
      setWarnings([]);
    }
  };

  const handleFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) {
      void handleFile(file);
    }
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isDragging) {
      setIsDragging(true);
    }
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void handleFile(file);
    }
  };

  const handleDropzoneClick = () => {
    fileInputRef.current?.click();
  };

  const handleDropzoneKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      fileInputRef.current?.click();
    }
  };

  const handleLoadDemo = () => {
    setError(null);
    setWarnings([]);
    setLoadedFileName('Demo Admiral Profile');
    onArsenalLoaded(createDemoArsenal());
  };

  const handleParsePaste = () => {
    const secondary = equipJson.trim() === '' ? undefined : equipJson;
    handleParsedText(primaryJson, secondary, 'Pasted JSON');
  };

  const handleClear = () => {
    setError(null);
    setWarnings([]);
    setLoadedFileName(null);
    onClearArsenal();
  };

  return (
    <section className="panel arsenal-panel" aria-labelledby="arsenal-panel-heading">
      <div className="panel-header">
        <div>
          <h2 id="arsenal-panel-heading">1. Admiral Arsenal</h2>
          <p className="panel-subtitle">
            Import your KC3Kai <code>.kc3</code> profile or FleetAnalysis JSON, or load a
            built-in HQ 115 demo roster.
          </p>
        </div>
        <div className="panel-actions">
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleLoadDemo}
          >
            Load Demo Admiral Arsenal
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            aria-expanded={isPasteOpen}
            onClick={() => setIsPasteOpen((prev) => !prev)}
          >
            {isPasteOpen ? 'Hide Paste Area' : 'Paste JSON'}
          </button>
        </div>
      </div>

      {arsenal && (
        <div className="summary-bar" aria-live="polite">
          <div className="summary-stats">
            <div className="summary-stat">
              <span className="summary-stat-label">HQ Level</span>
              <strong className="summary-stat-value">{arsenal.hqLevel}</strong>
            </div>
            <div className="summary-stat">
              <span className="summary-stat-label">Ships</span>
              <strong className="summary-stat-value">{arsenal.ships.length}</strong>
            </div>
            <div className="summary-stat">
              <span className="summary-stat-label">Equipment</span>
              <strong className="summary-stat-value">{arsenal.equipment.length}</strong>
            </div>
            <div className="summary-stat">
              <span className="summary-stat-label">Source</span>
              <strong className="summary-stat-value">
                {formatSourceLabel(arsenal.sourceFormat)}
                {loadedFileName ? ` (${loadedFileName})` : ''}
              </strong>
            </div>
          </div>

          {shipTypeCounts.length > 0 && (
            <div className="pill-list" aria-label="Top ship type counts">
              {shipTypeCounts.map(([type, count]) => (
                <span key={type} className="pill">
                  {type} &times; {count}
                </span>
              ))}
            </div>
          )}

          <button
            type="button"
            className="btn btn-secondary"
            onClick={handleClear}
          >
            Clear / Replace
          </button>
        </div>
      )}

      {!arsenal && (
        <div
          role="button"
          tabIndex={0}
          className={`dropzone${isDragging ? ' dropzone-active' : ''}`}
          onClick={handleDropzoneClick}
          onKeyDown={handleDropzoneKeyDown}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
        >
          <p className="dropzone-title">
            Drop a <code>.kc3</code> or <code>.json</code> export here, or click to browse
          </p>
          <p className="dropzone-hint">
            Supports KC3Kai profile exports and FleetAnalysis ship/equipment JSON. Everything
            stays 100% local in your browser.
          </p>
        </div>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept=".kc3,.json,.txt"
        className="sr-only"
        hidden
        onChange={handleFileInputChange}
      />

      {isPasteOpen && (
        <div className="paste-area">
          <label className="field">
            <span>KC3 Profile or FleetAnalysis Ships JSON</span>
            <textarea
              rows={6}
              value={primaryJson}
              onChange={(e) => setPrimaryJson(e.target.value)}
              placeholder='Paste .kc3 JSON ({ "player": ..., "ships": ... }) or FleetAnalysis JSON array ([...])'
            />
          </label>

          <label className="field">
            <span>Optional FleetAnalysis Equipment JSON Array</span>
            <textarea
              rows={3}
              value={equipJson}
              onChange={(e) => setEquipJson(e.target.value)}
              placeholder='Optional: paste separate FleetAnalysis equipment array ([{ "id": ..., "lv": ... }])'
            />
          </label>

          <div className="paste-actions">
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleParsePaste}
              disabled={primaryJson.trim() === ''}
            >
              Parse &amp; Load Arsenal
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setPrimaryJson('');
                setEquipJson('');
              }}
              disabled={primaryJson === '' && equipJson === ''}
            >
              Clear Text
            </button>
          </div>
        </div>
      )}

      {error && (
        <div role="alert" className="banner banner-error">
          <strong>Import Error:</strong> {error}
        </div>
      )}

      {warnings.length > 0 && (
        <div role="status" className="banner banner-warning">
          <strong>Import Warnings ({warnings.length}):</strong>
          <ul className="banner-list">
            {warnings.slice(0, 5).map((warning, idx) => (
              <li key={idx}>{warning}</li>
            ))}
            {warnings.length > 5 && (
              <li>...and {warnings.length - 5} more warning(s).</li>
            )}
          </ul>
        </div>
      )}
    </section>
  );
}
