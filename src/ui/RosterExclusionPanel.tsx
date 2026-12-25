import { useMemo, useState } from 'react';
import { getShipById } from '../data/masterData';
import type { MasterDataCatalog } from '../data/masterData';
import type { OwnedShip, PlayerArsenal } from '../types/domain';

export type RosterExclusionPanelProps = {
  arsenal: PlayerArsenal;
  catalog: MasterDataCatalog | null;
  excludedIds: readonly number[];
  onToggleExclude: (instanceId: number) => void;
  onClearExclusions: () => void;
};

interface ResolvedRosterShip {
  ship: OwnedShip;
  name: string;
  nameJP: string;
  type: string;
}

const SHIP_TYPE_ORDER: readonly string[] = [
  'BB',
  'FBB',
  'BBV',
  'CV',
  'CVB',
  'CVL',
  'CA',
  'CAV',
  'CL',
  'CLT',
  'DD',
  'DE',
  'AV',
  'SS',
  'SSV',
  'AS',
  'AR',
  'CT',
  'AO',
  'LHA',
];

function compareShipTypes(a: string, b: string): number {
  const idxA = SHIP_TYPE_ORDER.indexOf(a);
  const idxB = SHIP_TYPE_ORDER.indexOf(b);
  if (idxA !== -1 && idxB !== -1) {
    return idxA - idxB;
  }
  if (idxA !== -1) return -1;
  if (idxB !== -1) return 1;
  return a.localeCompare(b);
}

export function RosterExclusionPanel({
  arsenal,
  catalog,
  excludedIds,
  onToggleExclude,
  onClearExclusions,
}: RosterExclusionPanelProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedType, setSelectedType] = useState<string>('ALL');

  const excludedSet = useMemo(() => new Set(excludedIds), [excludedIds]);

  const resolvedShips = useMemo<ResolvedRosterShip[]>(() => {
    const list = arsenal.ships.map((ship) => {
      const master = catalog ? getShipById(catalog, ship.masterId) : undefined;
      return {
        ship,
        name: master?.name ?? `Ship #${ship.masterId}`,
        nameJP: master?.nameJP ?? '',
        type: master?.type ?? 'Unknown',
      };
    });

    list.sort(
      (a, b) =>
        b.ship.level - a.ship.level ||
        a.name.localeCompare(b.name) ||
        a.ship.instanceId - b.ship.instanceId,
    );
    return list;
  }, [arsenal.ships, catalog]);

  const typeCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const entry of resolvedShips) {
      counts.set(entry.type, (counts.get(entry.type) ?? 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => compareShipTypes(a[0], b[0]));
  }, [resolvedShips]);

  const activeType = useMemo(() => {
    if (selectedType === 'ALL') {
      return 'ALL';
    }
    return typeCounts.some(([type]) => type === selectedType) ? selectedType : 'ALL';
  }, [selectedType, typeCounts]);

  const filteredShips = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return resolvedShips.filter((entry) => {
      if (activeType !== 'ALL' && entry.type !== activeType) {
        return false;
      }
      if (query === '') {
        return true;
      }
      return (
        entry.name.toLowerCase().includes(query) ||
        entry.nameJP.toLowerCase().includes(query) ||
        entry.type.toLowerCase().includes(query)
      );
    });
  }, [resolvedShips, activeType, searchQuery]);

  return (
    <section
      className="panel roster-exclusion-panel"
      aria-labelledby="roster-exclusion-heading"
    >
      <div className="panel-header">
        <div className="panel-title-group">
          <h2 id="roster-exclusion-heading">Roster Exclusions &amp; Ship Locks</h2>
          <span className="badge" aria-live="polite">
            {excludedIds.length} excluded
          </span>
        </div>

        <div className="panel-actions">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onClearExclusions}
            disabled={excludedIds.length === 0}
          >
            Clear Exclusions
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            aria-expanded={isExpanded}
            aria-controls="roster-exclusion-body"
            onClick={() => setIsExpanded((prev) => !prev)}
          >
            {isExpanded ? 'Hide Roster' : `Manage Roster (${arsenal.ships.length})`}
          </button>
        </div>
      </div>

      {isExpanded && (
        <div id="roster-exclusion-body" className="roster-exclusion-body">
          <div className="roster-controls">
            <label className="field roster-search">
              <span className="sr-only">Search ships by name or type</span>
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by ship name or type (e.g. Yuudachi, DD, CV)..."
              />
            </label>

            <div className="pill-list" role="group" aria-label="Filter by ship type">
              <button
                type="button"
                className={`pill pill-filter${activeType === 'ALL' ? ' pill-active' : ''}`}
                aria-pressed={activeType === 'ALL'}
                onClick={() => setSelectedType('ALL')}
              >
                All ({resolvedShips.length})
              </button>
              {typeCounts.map(([type, count]) => (
                <button
                  key={type}
                  type="button"
                  className={`pill pill-filter${activeType === type ? ' pill-active' : ''}`}
                  aria-pressed={activeType === type}
                  onClick={() => setSelectedType(type)}
                >
                  {type} ({count})
                </button>
              ))}
            </div>
          </div>

          {filteredShips.length === 0 ? (
            <p className="empty-state">
              No ships match the current filter.
            </p>
          ) : (
            <div className="roster-grid">
              {filteredShips.map(({ ship, name, type }) => {
                const isExcluded = excludedSet.has(ship.instanceId);
                return (
                  <label
                    key={ship.instanceId}
                    className={`roster-item${isExcluded ? ' roster-item-excluded' : ''}`}
                  >
                    <input
                      type="checkbox"
                      checked={isExcluded}
                      aria-label={`Exclude ${name}`}
                      onChange={() => onToggleExclude(ship.instanceId)}
                    />
                    <span className="roster-item-info">
                      <span className="roster-item-name">{name}</span>
                      <span className="roster-item-meta">
                        <span className="pill pill-type">{type}</span>
                        <span>Lv. {ship.level}</span>
                        {ship.sallyArea !== undefined && (
                          <span className="pill pill-lock">Tag {ship.sallyArea}</span>
                        )}
                        {isExcluded && (
                          <span className="roster-item-status">Excluded</span>
                        )}
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
