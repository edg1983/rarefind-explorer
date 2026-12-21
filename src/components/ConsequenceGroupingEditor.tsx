import React, { useMemo, useRef, useState } from 'react';
import { ConsequenceGroup, ConsequenceGroupingConfig } from '../types/variant';
import {
  cloneDefaultConsequenceGrouping,
  CONSEQUENCE_GROUP_META,
  CONSEQUENCE_GROUPS,
  GREENDB_REGULATORY_CONSEQUENCES,
  isDefaultConsequenceGrouping,
  isGreenDbConsequenceTerm,
  moveConsequenceToGroup,
} from '../lib/consequenceGrouping';

interface ConsequenceGroupingEditorProps {
  grouping: ConsequenceGroupingConfig;
  onChange: (next: ConsequenceGroupingConfig) => void;
  availableConsequences?: string[];
  reclassifiedCount?: number;
  defaultOpen?: boolean;
  open?: boolean;
  onToggleOpen?: (open: boolean) => void;
}

type DropTarget = ConsequenceGroup | 'unassigned';

export const ConsequenceGroupingEditor: React.FC<ConsequenceGroupingEditorProps> = ({
  grouping,
  onChange,
  availableConsequences = [],
  reclassifiedCount = 0,
  defaultOpen = false,
  open,
  onToggleOpen,
}) => {
  const [internalOpen, setInternalOpen] = useState(defaultOpen);
  const isOpen = open !== undefined ? open : internalOpen;
  const setIsOpen = (val: boolean) => {
    if (onToggleOpen) onToggleOpen(val);
    else setInternalOpen(val);
  };

  const dragTermRef = useRef<string | null>(null);
  const [dragTerm, setDragTerm] = useState<string | null>(null);
  const [dragOverTarget, setDragOverTarget] = useState<DropTarget | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [newTermText, setNewTermText] = useState('');
  const [newTermGroup, setNewTermGroup] = useState<ConsequenceGroup>('coding');

  const isDefault = useMemo(() => isDefaultConsequenceGrouping(grouping), [grouping]);

  const observedSet = useMemo(() => {
    const set = new Set<string>();
    for (const c of availableConsequences) {
      if (c.trim()) set.add(c.trim().toLowerCase());
    }
    return set;
  }, [availableConsequences]);

  const assignedLowerSet = useMemo(() => {
    const set = new Set<string>();
    for (const g of CONSEQUENCE_GROUPS) {
      for (const term of grouping[g]) set.add(term.toLowerCase());
    }
    return set;
  }, [grouping]);

  const unassignedObserved = useMemo(() => {
    const list: string[] = [];
    const seen = new Set<string>();
    for (const raw of availableConsequences) {
      const clean = raw.trim();
      if (!clean || isGreenDbConsequenceTerm(clean)) continue;
      const lower = clean.toLowerCase();
      if (assignedLowerSet.has(lower) || seen.has(lower)) continue;
      seen.add(lower);
      list.push(clean);
    }
    return list.sort();
  }, [availableConsequences, assignedLowerSet]);

  const observedGreenDb = useMemo(() => {
    const set = new Set<string>(GREENDB_REGULATORY_CONSEQUENCES);
    for (const c of availableConsequences) {
      const clean = c.trim();
      if (clean && isGreenDbConsequenceTerm(clean)) set.add(clean);
    }
    return [...set].sort();
  }, [availableConsequences]);

  const q = searchQuery.trim().toLowerCase();
  const filterTerms = (terms: string[]) =>
    q ? terms.filter((t) => t.toLowerCase().includes(q)) : terms;

  const handleDragStart = (e: React.DragEvent, term: string) => {
    dragTermRef.current = term;
    e.dataTransfer.setData('text/plain', term);
    e.dataTransfer.effectAllowed = 'move';
    // Defer state update by one frame so Chromium does not cancel the native HTML5 drag session
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => setDragTerm(term));
    } else {
      setDragTerm(term);
    }
  };

  const handleDragOver = (e: React.DragEvent, target: DropTarget) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverTarget !== target) setDragOverTarget(target);
  };

  const handleDragLeave = (e: React.DragEvent, target: DropTarget) => {
    if (
      dragOverTarget === target &&
      !e.currentTarget.contains(e.relatedTarget as Node | null)
    ) {
      setDragOverTarget(null);
    }
  };

  const handleDrop = (e: React.DragEvent, target: DropTarget) => {
    e.preventDefault();
    const term = e.dataTransfer.getData('text/plain') || dragTermRef.current || dragTerm;
    dragTermRef.current = null;
    setDragTerm(null);
    setDragOverTarget(null);
    if (!term || isGreenDbConsequenceTerm(term)) return;
    onChange(moveConsequenceToGroup(grouping, term, target));
  };

  const handleDragEnd = () => {
    dragTermRef.current = null;
    setDragTerm(null);
    setDragOverTarget(null);
  };

  const handleAddCustomTerm = () => {
    const clean = newTermText.trim();
    if (!clean || isGreenDbConsequenceTerm(clean)) return;
    onChange(moveConsequenceToGroup(grouping, clean, newTermGroup));
    setNewTermText('');
  };

  return (
    <section
      className="panel-card csq-grouping-panel"
      aria-label="Consequence Grouping Configuration"
      data-testid="consequence-grouping-panel"
    >
      <div className="toolbar-row">
        <div className="csq-grouping-title-row">
          <button
            type="button"
            className="btn-secondary btn-xs"
            data-testid="toggle-consequence-grouping-btn"
            aria-expanded={isOpen}
            onClick={() => setIsOpen(!isOpen)}
          >
            {isOpen ? '▾ Hide' : '▸ Customize'} Consequence Grouping
          </button>
          <span className={`badge ${isDefault ? 'badge-muted' : 'badge-exonic'}`}>
            {isDefault ? 'Default SO Grouping' : 'Customized'}
          </span>
          {reclassifiedCount > 0 && (
            <span className="badge badge-coding" data-testid="reclassified-count-badge">
              {reclassifiedCount} row(s) reclassified
            </span>
          )}
          <span className="muted-small">
            Hierarchy: <strong>Coding</strong> ⊂ <strong>Exonic</strong> ⊂ <strong>Genic</strong> ·{' '}
            Drag &amp; drop consequences between groups
          </span>
        </div>

        {!isDefault && (
          <button
            type="button"
            className="btn-xs"
            data-testid="reset-consequence-grouping-btn"
            onClick={() => onChange(cloneDefaultConsequenceGrouping())}
          >
            Reset to Defaults
          </button>
        )}
      </div>

      {isOpen && (
        <div className="csq-grouping-body mt-sm" data-testid="consequence-grouping-editor">
          <div className="inline-controls mb-sm">
            <input
              type="text"
              data-testid="csq-group-search-input"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter consequence terms..."
              aria-label="Filter consequence terms"
            />
            <div className="btn-row-tight">
              <input
                type="text"
                data-testid="csq-add-term-input"
                value={newTermText}
                onChange={(e) => setNewTermText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddCustomTerm();
                  }
                }}
                placeholder="Add custom SO term..."
                aria-label="Add custom SO consequence term"
              />
              <select
                aria-label="Target group for custom term"
                data-testid="csq-add-term-group"
                value={newTermGroup}
                onChange={(e) => setNewTermGroup(e.target.value as ConsequenceGroup)}
              >
                {CONSEQUENCE_GROUPS.map((g) => (
                  <option key={g} value={g}>
                    {CONSEQUENCE_GROUP_META[g].shortLabel}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="btn-xs btn-secondary"
                data-testid="csq-add-term-btn"
                disabled={!newTermText.trim()}
                onClick={handleAddCustomTerm}
              >
                + Add Term
              </button>
            </div>
            <button
              type="button"
              className="btn-xs"
              data-testid="reset-consequence-grouping-inner-btn"
              disabled={isDefault}
              onClick={() => onChange(cloneDefaultConsequenceGrouping())}
            >
              Reset Defaults
            </button>
          </div>

          <div className="csq-dropzone-grid">
            {CONSEQUENCE_GROUPS.map((group) => {
              const meta = CONSEQUENCE_GROUP_META[group];
              const terms = filterTerms(grouping[group]);
              const isOver = dragOverTarget === group;
              return (
                <div
                  key={group}
                  className={`csq-dropzone ${isOver ? 'csq-dropzone-active' : ''}`}
                  data-testid={`csq-dropzone-${group}`}
                  onDragEnter={(e) => handleDragOver(e, group)}
                  onDragOver={(e) => handleDragOver(e, group)}
                  onDragLeave={(e) => handleDragLeave(e, group)}
                  onDrop={(e) => handleDrop(e, group)}
                >
                  <div className="csq-dropzone-header">
                    <span className={`badge ${meta.badgeClass}`}>{meta.label}</span>
                    <span className="muted-small">{grouping[group].length}</span>
                  </div>
                  <p className="muted-small csq-dropzone-desc">{meta.description}</p>
                  <div className="csq-chip-container">
                    {terms.length === 0 ? (
                      <span className="muted-small csq-empty-hint">Drop consequence terms here</span>
                    ) : (
                      terms.map((term) => {
                        const isObserved = observedSet.has(term.toLowerCase());
                        return (
                          <div
                            key={term}
                            draggable
                            onDragStart={(e) => handleDragStart(e, term)}
                            onDragEnd={handleDragEnd}
                            className={`csq-drag-chip ${isObserved ? 'csq-drag-chip-observed' : ''} ${
                              dragTerm === term ? 'csq-drag-chip-dragging' : ''
                            }`}
                            data-testid={`csq-chip-${term}`}
                            title={
                              isObserved
                                ? `${term} (present in loaded dataset — drag to move or use selector)`
                                : `${term} (drag to move or use selector)`
                            }
                          >
                            <span className="csq-drag-handle" aria-hidden="true">
                              ⋮⋮
                            </span>
                            <span className="csq-chip-label">{term}</span>
                            <select
                              className="csq-chip-move-select"
                              aria-label={`Move ${term} to group`}
                              data-testid={`csq-move-${term}`}
                              draggable={false}
                              onMouseDown={(e) => e.stopPropagation()}
                              value={group}
                              onChange={(e) =>
                                onChange(
                                  moveConsequenceToGroup(
                                    grouping,
                                    term,
                                    e.target.value as DropTarget
                                  )
                                )
                              }
                            >
                              {CONSEQUENCE_GROUPS.map((g) => (
                                <option key={g} value={g}>
                                  {CONSEQUENCE_GROUP_META[g].shortLabel}
                                </option>
                              ))}
                              <option value="unassigned">Unassigned</option>
                            </select>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="csq-bottom-row mt-sm">
            <div
              className={`csq-dropzone csq-dropzone-compact ${
                dragOverTarget === 'unassigned' ? 'csq-dropzone-active' : ''
              }`}
              data-testid="csq-dropzone-unassigned"
              onDragEnter={(e) => handleDragOver(e, 'unassigned')}
              onDragOver={(e) => handleDragOver(e, 'unassigned')}
              onDragLeave={(e) => handleDragLeave(e, 'unassigned')}
              onDrop={(e) => handleDrop(e, 'unassigned')}
            >
              <div className="csq-dropzone-header">
                <span className="badge badge-muted">Unassigned / Non-genic Pool</span>
                <span className="muted-small">{unassignedObserved.length} observed</span>
              </div>
              <p className="muted-small csq-dropzone-desc">
                Drop here to unassign a consequence, or drag newly observed dataset terms into a group above.
              </p>
              <div className="csq-chip-container">
                {filterTerms(unassignedObserved).length === 0 ? (
                  <span className="muted-small csq-empty-hint">
                    No unassigned non-regulatory terms observed in loaded data.
                  </span>
                ) : (
                  filterTerms(unassignedObserved).map((term) => (
                    <div
                      key={term}
                      draggable
                      onDragStart={(e) => handleDragStart(e, term)}
                      onDragEnd={handleDragEnd}
                      className="csq-drag-chip csq-drag-chip-observed"
                      data-testid={`csq-chip-${term}`}
                    >
                      <span className="csq-drag-handle" aria-hidden="true">
                        ⋮⋮
                      </span>
                      <span className="csq-chip-label">{term}</span>
                      <select
                        className="csq-chip-move-select"
                        aria-label={`Assign ${term} to group`}
                        data-testid={`csq-move-${term}`}
                        draggable={false}
                        onMouseDown={(e) => e.stopPropagation()}
                        value="unassigned"
                        onChange={(e) =>
                          onChange(
                            moveConsequenceToGroup(grouping, term, e.target.value as DropTarget)
                          )
                        }
                      >
                        <option value="unassigned">Unassigned</option>
                        {CONSEQUENCE_GROUPS.map((g) => (
                          <option key={g} value={g}>
                            {CONSEQUENCE_GROUP_META[g].shortLabel}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="csq-dropzone csq-dropzone-compact csq-dropzone-readonly">
              <div className="csq-dropzone-header">
                <span className="badge badge-controlled">Regulatory (GREEN-DB / Fixed)</span>
                <span className="muted-small">{observedGreenDb.length}</span>
              </div>
              <p className="muted-small csq-dropzone-desc">
                Regulatory provenance (<code>closest</code> / <code>controlled</code>) is determined from GREEN-DB region links and GREEN-VARAN <code>greendb_*</code> annotations.
              </p>
              <div className="csq-chip-container">
                {observedGreenDb.map((term) => (
                  <span key={term} className="badge badge-controlled">
                    {term}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
