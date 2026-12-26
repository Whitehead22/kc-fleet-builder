import { useMemo, useState } from 'react';
import { getShipById } from '../data/masterData';
import type { MasterDataCatalog } from '../data/masterData';
import type { OwnedShip, PlayerArsenal } from '../types/domain';

export type RosterExclusionPanelProps = {
  arsenal: PlayerArsenal;
  catalog: MasterDataCatalog | null;
  includedIds: readonly number[];
  excludedIds: readonly number[];
  onToggleInclude: (instanceId: number) => void;
  onToggleExclude: (instanceId: number) => void;
  onClearIncluded: () => void;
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
  includedIds,
  excludedIds,
  onToggleInclude,
  onToggleExclude,
  onClearIncluded,
  onClearExclusions,
}: RosterExclusionPanelProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedType, setSelectedType] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'all' | 'included' | 'excluded'>('all');

  const includedSet = useMemo(() => new Set(includedIds), [includedIds]);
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
      if (statusFilter === 'included' && !includedSet.has(entry.ship.instanceId)) {
        return false;
      }
      if (statusFilter === 'excluded' && !excludedSet.has(entry.ship.instanceId)) {
        return false;
      }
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
  }, [resolvedShips, statusFilter, includedSet, excludedSet, activeType, searchQuery]);

  return (
    <section
      className="panel roster-exclusion-panel"
      aria-labelledby="roster-exclusion-heading"
    >
      <div className="panel-header">
        <div className="panel-title-group">
          <h2 id="roster-exclusion-heading">Roster Selection (Include / Exclude)</h2>
          {includedIds.length > 0 && (
            <span className="badge badge-included" aria-live="polite">
              {includedIds.length} included ({includedIds.length <= 6 ? 'must-include' : 'roster pool'})
            </span>
          )}
          <span className="badge" aria-live="polite">
            {excludedIds.length} excluded
          </span>
        </div>

        <div className="panel-actions">
          {includedIds.length > 0 && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={onClearIncluded}
            >
              Clear Included
            </button>
          )}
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

      {includedIds.length > 0 && (
        <div className="roster-include-hint" role="note">
          {includedIds.length <= 6 ? (
            <>
              <strong>Must-Include Mode ({includedIds.length} ship{includedIds.length === 1 ? '' : 's'}):</strong>{' '}
              Every included ship is required in the fleet; remaining slots are filled from your
              non-excluded roster. (On smaller maps where included count exceeds fleet size, the
              fleet is picked exclusively from your included ships.)
            </>
          ) : (
            <>
              <strong>Roster-Pool Mode ({includedIds.length} ships):</strong>{' '}
              Fleets will be constructed exclusively from your included ship pool.
            </>
          )}
        </div>
      )}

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

            <div className="pill-list" role="group" aria-label="Filter by selection status">
              <button
                type="button"
                className={`pill pill-filter${statusFilter === 'all' ? ' pill-active' : ''}`}
                aria-pressed={statusFilter === 'all'}
                onClick={() => setStatusFilter('all')}
              >
                All ({resolvedShips.length})
              </button>
              <button
                type="button"
                className={`pill pill-filter${statusFilter === 'included' ? ' pill-active' : ''}`}
                aria-pressed={statusFilter === 'included'}
                onClick={() => setStatusFilter('included')}
              >
                Included ({includedIds.length})
              </button>
              <button
                type="button"
                className={`pill pill-filter${statusFilter === 'excluded' ? ' pill-active' : ''}`}
                aria-pressed={statusFilter === 'excluded'}
                onClick={() => setStatusFilter('excluded')}
              >
                Excluded ({excludedIds.length})
              </button>
            </div>

            <div className="pill-list" role="group" aria-label="Filter by ship type">
              <button
                type="button"
                className={`pill pill-filter${activeType === 'ALL' ? ' pill-active' : ''}`}
                aria-pressed={activeType === 'ALL'}
                onClick={() => setSelectedType('ALL')}
              >
                All Types ({resolvedShips.length})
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
                const isIncluded = includedSet.has(ship.instanceId);
                const isExcluded = excludedSet.has(ship.instanceId);
                return (
                  <div
                    key={ship.instanceId}
                    className={`roster-item${
                      isIncluded
                        ? ' roster-item-included'
                        : isExcluded
                          ? ' roster-item-excluded'
                          : ''
                    }`}
                  >
                    <div className="roster-item-info">
                      <span className="roster-item-name">{name}</span>
                      <span className="roster-item-meta">
                        <span className="pill pill-type">{type}</span>
                        <span>Lv. {ship.level}</span>
                        {ship.sallyArea !== undefined && (
                          <span className="pill pill-lock">Tag {ship.sallyArea}</span>
                        )}
                      </span>
                    </div>
                    <div className="roster-item-actions" role="group" aria-label={`${name} selection`}>
                      <button
                        type="button"
                        className={`roster-toggle-btn roster-toggle-include${isIncluded ? ' active' : ''}`}
                        aria-pressed={isIncluded}
                        aria-label={`Include ${name}`}
                        title="Require ship in fleet (or restrict to included pool when > fleet size)"
                        onClick={() => onToggleInclude(ship.instanceId)}
                      >
                        +Inc
                      </button>
                      <button
                        type="button"
                        className={`roster-toggle-btn roster-toggle-exclude${isExcluded ? ' active' : ''}`}
                        aria-pressed={isExcluded}
                        aria-label={`Exclude ${name}`}
                        title="Exclude ship from optimizer consideration"
                        onClick={() => onToggleExclude(ship.instanceId)}
                      >
                        −Exc
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
